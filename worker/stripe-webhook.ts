import {billingEvent,checkoutLines,recordOrder} from "./commerce";
import {first} from "./ledger";
import {getClient} from "./clients";
// Stripe webhook: payment events become client records.
//
// POST /api/stripe/webhook — registered in the Stripe dashboard, signed with
// the STRIPE_WEBHOOK_SECRET worker secret. Until that secret is set the
// endpoint answers 503, so deploying this code before the dashboard setup is
// harmless. Stripe retries any non-2xx. Duplicate deliveries are handled by
// a processing claim: the event-id key is written BEFORE handling with a
// 60s TTL, so a concurrent second delivery answers 503 (Stripe retries it
// after the first run completes and then sees the completed key); after
// handling succeeds the key is overwritten with the 30-day TTL. A failed
// run leaves only the short claim, so Stripe's retry reprocesses it. The
// handlers are also upserts (resolve-then-create), so sequential retries
// never duplicate a client.
//
// Events handled:
//   checkout.session.completed  -> create/update the client (stage onboarding)
//   invoice.paid                -> billingStatus active, stamp lastInvoicePaidAt
//   invoice.payment_failed      -> billingStatus past_due, stamp paymentFailedAt
//   customer.subscription.updated -> mirror the subscription status
//   customer.subscription.deleted -> billingStatus canceled, stamp canceledAt
//   checkout.session.expired    -> store an abandoned checkout (see
//                                  recovery.ts; one follow-up email later)
//   charge.dispute.created      -> record the dispute, flag the client, and
//                                  alert the WEBAO inbox immediately
//   invoice.payment_action_required -> flag the client (the portal banners
//                                  it) and email Stripe's confirmation link
// Anything else is acknowledged and ignored.

import { putJson } from "./kv";
import { EMAIL_RE, isTestMode, json, err, timingSafeEqual, clampStr, randomHex } from "./util";
import { buildInboxEmail, notifyInbox, sendClientEmail, INBOX_ADDRESS } from "./mailer";
import { storeAbandonedCheckout } from "./recovery";
import {
  createClient,
  findClientByCustomer,
  findClientByEmail,
  adsPlatformFromItems,
  hasAdsPack,
  mergeItems,
  saveClient,
  type BillingStatus,
  type Client,
} from "./clients";

/** Buying the Ads Pack opens its onboarding track on the client record. */
function ensureAdsState(client: Client): void {
  if (hasAdsPack(client) && !client.ads) {
    client.ads = {
      status: "onboarding",
      platform: adsPlatformFromItems(client.items) ?? "meta",
      updatedAt: Date.now(),
    };
  }
}

const SIGNATURE_TOLERANCE_SEC = 300;
const EVENT_TTL_SEC = 30 * 24 * 60 * 60;
/** Processing-claim TTL: long enough for one handler run, short enough that
 *  a failed run's claim expires before Stripe gives up retrying. */
const CLAIM_TTL_SEC = 60;

/** The Website touchup discount coupon (Stripe): 15% off any subscription
 *  for the first 3 months. Checkout applies it automatically when the
 *  touchup is bought together with a subscription. A standalone touchup
 *  earns a per-buyer promotion code instead (see issueTouchupCode): the
 *  coupon id itself is never typed by a buyer, and the coupon carries no
 *  redemption cap in Stripe because a cap there would be global, not per
 *  buyer. */
const TOUCHUP_COUPON_ID = "WEBAOFIXIT15";
const TOUCHUP_ITEM_KEY = "website-touchup-onetime";

// ---------------------------------------------------------------------------
// Signature verification (Stripe's v1 scheme: HMAC-SHA256 of "<t>.<payload>")
// ---------------------------------------------------------------------------

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Verify a Stripe-Signature header against the raw request body.
 * Exported for tests. `nowSec` is injectable for deterministic tests.
 */
export async function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header) return false;
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t") timestamp = v;
    if (k === "v1") signatures.push(v);
  }
  const ts = parseInt(timestamp, 10);
  if (!timestamp || isNaN(ts) || signatures.length === 0) return false;
  if (Math.abs(nowSec - ts) > SIGNATURE_TOLERANCE_SEC) return false;
  const expected = await hmacSha256Hex(secret, `${ts}.${rawBody}`);
  return signatures.some((sig) => timingSafeEqual(sig, expected));
}

// ---------------------------------------------------------------------------
// Event shapes (only the fields this handler reads)
// ---------------------------------------------------------------------------

interface StripeEvent {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> };
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

async function resolveClient(
  kv: KVNamespace,
  customerId: string,
  email: string,
): Promise<Client | null> {
  if (customerId) {
    const byCustomer = await findClientByCustomer(kv, customerId);
    if (byCustomer) return byCustomer;
  }
  if (email) return findClientByEmail(kv, email, { strict: true });
  return null;
}

/** True when this checkout bought a touchup on its own: no subscription
 *  was created and no recurring item is in the cart, so checkout did not
 *  apply the discount and the buyer is owed a code instead. */
function isStandaloneTouchup(items: string[], subscriptionId: string): boolean {
  if (!items.includes(TOUCHUP_ITEM_KEY)) return false;
  if (subscriptionId) return false;
  return !items.some((k) => k.endsWith("-month") || k.endsWith("-year"));
}

async function onCheckoutCompleted(
  kv: KVNamespace,
  env: Env,
  event: StripeEvent,
): Promise<void> {
  const s = event.data.object;
  const details = (s.customer_details || {}) as Record<string, unknown>;
  let email = (str(details.email) || str(s.customer_email)).trim().toLowerCase();
  const customerId = str(s.customer);
  const subscriptionId = str(s.subscription);
  const metadata = (s.metadata || {}) as Record<string, unknown>;
  if(env.PORTAL_DB && await first(env,"SELECT 1 FROM orders WHERE id=?",str(s.id)))return
  const verification=!!metadata.verification;
  if(verification){
    if (!env.PORTAL_DB||s.amount_total!==0||subscriptionId)throw Error("Invalid verification order")
    const valid=await first(env,"SELECT 1 FROM checkout_checks WHERE ticket=? AND session=? AND email=?",str(metadata.verification),str(s.id),email)
    if(!valid)throw Error("Unmatched verification order")
  }
  const lines=env.PORTAL_DB?await checkoutLines(env,s):[]
  const items:string[] = lines.length?lines.map(l=>l.key):str(metadata.items)
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const name = clampStr(details.name, 120).trim() || undefined;
  const at = event.created > 0 ? event.created * 1000 : Date.now();

  if (!email && !customerId) {
    console.error("stripe webhook: checkout session without email or customer", event.id);
    return;
  }

  let existing = await resolveClient(kv, customerId, email);
  let id:string|undefined
  if(env.PORTAL_DB){
    if(!email&&existing)email=existing.email
    if(!EMAIL_RE.test(email))throw Error("Missing purchase email")
    if(existing && email && existing.email!==email)throw Error("Customer email needs review")
    // Founding payment links stamp a slug (e.g. lart-du-naturel) in
    // metadata.client; only a real cl_ client id (private offers) is an
    // account assertion. A slug is informational and must not block a
    // first purchase with no existing client.
    if(typeof metadata.client==="string" && metadata.client.startsWith("cl_") && metadata.client!==existing?.id)throw Error("Offer account mismatch")
    const identity=await first(env,"INSERT INTO identities VALUES(?,?) ON CONFLICT(email) DO UPDATE SET email=excluded.email RETURNING client",email,existing?.id||"cl_"+randomHex(12))
    id=identity.client as string
    if(existing&&existing.id!==id)throw Error("Identity needs review")
    if(!existing)existing=await getClient(kv,id)
    if(existing&&existing.email!==email)throw Error("Identity email mismatch")
    if(customerId){
      const owner=await first(env,"INSERT INTO customers VALUES(?,?) ON CONFLICT(customer) DO UPDATE SET customer=excluded.customer RETURNING client",customerId,id)
      if(owner.client!==id)throw Error("Stripe customer conflict")
    }
  }
  if(verification && existing && existing.source!=="verification")throw Error("Verification inbox in use")
  if (!existing) {
    if (!EMAIL_RE.test(email)) {
      console.error("stripe webhook: checkout session with unusable email", event.id);
      return;
    }
    // The checkout stamps the buyer's language into session metadata; the
    // webhook is the one place that turns it into the client record. It
    // used to be dropped here, so every real client stayed lang-less and
    // got an English site and English mail regardless of checkout locale.
    const lang = str(metadata.lang) === "fr" ? "fr" : "en";
    const client = await createClient(kv, {
      id,
      ...(verification?{source:"verification",test:true,business:"WEBAO checkout verification"}:{}),
      email,
      name,
      items,
      lang,
      stripeCustomerId: customerId || undefined,
      stripeSubscriptionId: subscriptionId || undefined,
      billingStatus: subscriptionId ? "active" : "one-time",
    });
    client.lastCheckoutAt = at;
    ensureAdsState(client);
    await saveClient(kv, client);
    if(env.PORTAL_DB&&!await recordOrder(env,client,s,lines,at))return
    if(!verification)await notifyNewClient(env, client);
    if(!env.PORTAL_DB)await sendWelcomeEmail(env, client);
    if (isStandaloneTouchup(items, subscriptionId)) {
      await issueTouchupCode(env, client, customerId);
    }
    return;
  }

  if(verification){
    await recordOrder(env,existing,s,lines,at)
    return
  }
  // Repeat purchase: enrich the same record, never duplicate the client.
  if (customerId && !existing.stripeCustomerId) existing.stripeCustomerId = customerId;
  if (subscriptionId) existing.stripeSubscriptionId = subscriptionId;
  if (name && !existing.name) existing.name = name;
  if (email && existing.email !== email) existing.email = email;
  // A record that somehow has no language yet (pre-fix checkouts) takes
  // the language of this purchase; an existing language is never flipped
  // by a later checkout in another locale.
  if (!existing.lang) existing.lang = str(metadata.lang) === "fr" ? "fr" : "en";
  if(existing.test){existing.items=[];existing.ads=undefined}
  mergeItems(existing, items);
  if (existing.test) existing.test = undefined; // a real purchase graduates a test record
  ensureAdsState(existing);
  existing.lastCheckoutAt = at;
  if (subscriptionId && (existing.billingStatus === "none" || existing.billingStatus === "one-time")) {
    existing.billingStatus = "active";
  }
  await saveClient(kv, existing);
  if(env.PORTAL_DB&&!await recordOrder(env,existing,s,lines,at))return
  if (isStandaloneTouchup(items, subscriptionId)) {
    await issueTouchupCode(env, existing, customerId);
  }
}

async function onInvoice(
  kv: KVNamespace,
  event: StripeEvent,
  paid: boolean,
): Promise<void> {
  const inv = event.data.object;
  const customerId = str(inv.customer);
  const email = str(inv.customer_email).trim().toLowerCase();
  const client = await resolveClient(kv, customerId, email);
  if (!client) return; // Pre-webhook customer or unrelated account: nothing to mirror.
  const at = event.created > 0 ? event.created * 1000 : Date.now();
  // Billing events apply in event order only: a redelivered stale event
  // must never flip a newer state back (e.g. resurrect a canceled
  // subscription with a late invoice.paid).
  if (client.lastBillingEventAt && at < client.lastBillingEventAt) return;
  client.lastBillingEventAt = at;
  if (paid) {
    client.billingStatus = "active";
    client.lastInvoicePaidAt = at;
    client.paymentFailedAt = undefined;
    client.paymentActionRequired = undefined;
  } else {
    client.billingStatus = "past_due";
    client.paymentFailedAt = at;
  }
  if (customerId && !client.stripeCustomerId) client.stripeCustomerId = customerId;
  await saveClient(kv, client);
}

function mapSubscriptionStatus(status: string): BillingStatus | null {
  switch (status) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
      return "past_due";
    case "canceled":
      return "canceled";
    case "incomplete":
    case "incomplete_expired":
      return "incomplete";
    default:
      return null;
  }
}

async function onSubscription(
  kv: KVNamespace,
  event: StripeEvent,
  deleted: boolean,
): Promise<void> {
  const sub = event.data.object;
  const customerId = str(sub.customer);
  const client = await resolveClient(kv, customerId, "");
  if (!client) return;
  const at = event.created > 0 ? event.created * 1000 : Date.now();
  if (client.lastBillingEventAt && at < client.lastBillingEventAt) return;
  client.lastBillingEventAt = at;
  if (str(sub.id)) client.stripeSubscriptionId = str(sub.id);
  if (deleted) {
    client.billingStatus = "canceled";
    client.canceledAt = at;
  } else {
    const mapped = mapSubscriptionStatus(str(sub.status));
    if (mapped) client.billingStatus = mapped;
    if (mapped === "canceled" && !client.canceledAt) {
      client.canceledAt = at;
    }
  }
  await saveClient(kv, client);
}

async function onCheckoutExpired(kv: KVNamespace, event: StripeEvent): Promise<void> {
  if((event.data.object.metadata as {verification?:string})?.verification)return;
  const s = event.data.object;
  const details = (s.customer_details || {}) as Record<string, unknown>;
  let email = (str(details.email) || str(s.customer_email)).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return; // nobody to follow up with
  const metadata = (s.metadata || {}) as Record<string, unknown>;
  const items = str(metadata.items)
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  await storeAbandonedCheckout(kv, {
    sessionId: str(s.id),
    email,
    name: clampStr(details.name, 120).trim() || undefined,
    items,
    amountTotal: typeof s.amount_total === "number" ? s.amount_total : undefined,
    currency: str(s.currency) || undefined,
    lang: str(metadata.lang) === "fr" ? "fr" : "en",
    createdAt: event.created > 0 ? event.created * 1000 : Date.now(),
    status: "pending",
  });
}

async function onDisputeCreated(
  kv: KVNamespace,
  env: Env,
  event: StripeEvent,
): Promise<void> {
  const d = event.data.object;
  const disputeId = str(d.id);
  if (!disputeId) return;
  const chargeId = str(d.charge);
  const at = event.created > 0 ? event.created * 1000 : Date.now();
  const evidence = (d.evidence_details || {}) as Record<string, unknown>;
  const dueBySec = typeof evidence.due_by === "number" ? evidence.due_by : 0;

  // Best effort: resolve the client through the charge's customer (the
  // dispute object itself carries no customer id).
  let client: Client | null = null;
  if (chargeId && env.STRIPE_SECRET_KEY) {
    try {
      const res = await fetch(`https://api.stripe.com/v1/charges/${chargeId}`, {
        headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
      });
      if (res.ok) {
        const charge = (await res.json()) as Record<string, unknown>;
        client = await findClientByCustomer(kv, str(charge.customer));
      }
    } catch {
      // The record and the alert below still go out without the match.
    }
  }
  if (client) {
    client.disputeFlag = { disputeId, at };
    await saveClient(kv, client);
  }
  const amount = typeof d.amount === "number" ? d.amount : 0;
  const currency = (str(d.currency) || "cad").toUpperCase();
  const money = `${(amount / 100).toFixed(2)} ${currency}`;
  await putJson(kv, "dispute:" + disputeId, {
    id: disputeId,
    chargeId,
    amount,
    currency: currency.toLowerCase(),
    reason: str(d.reason),
    status: str(d.status),
    dueBy: dueBySec ? dueBySec * 1000 : undefined,
    clientId: client?.id,
    email: client?.email,
    at,
  });
  await notifyInbox(env, "billing", `Stripe dispute opened: ${money}`, [
    "A charge dispute (chargeback) was opened in Stripe.",
    "",
    `Dispute: ${disputeId}`,
    `Amount: ${money}`,
    `Reason: ${str(d.reason) || "(not given)"}`,
    dueBySec
      ? `Evidence due by: ${new Date(dueBySec * 1000).toISOString()}`
      : "Evidence due by: see Stripe",
    client ? `Client: ${client.email} (${client.id})` : "Client: not matched to a record",
    "",
    "Respond in the Stripe Dashboard (Payments, then Disputes) before the deadline; an unanswered dispute is lost automatically.",
  ]);
}

async function onPaymentActionRequired(
  kv: KVNamespace,
  env: Env,
  event: StripeEvent,
): Promise<void> {
  const inv = event.data.object;
  const customerId = str(inv.customer);
  const email = str(inv.customer_email).trim().toLowerCase();
  const client = await resolveClient(kv, customerId, email);
  if (!client) return;
  const url = str(inv.hosted_invoice_url);
  // Without a URL there is nothing to banner: persisting the flag would
  // render a "Confirm my payment" button pointing nowhere, so bail out
  // before any write.
  if (!url) return;
  const at = event.created > 0 ? event.created * 1000 : Date.now();
  // Billing events apply in event order only: a redelivered older event
  // must never re-flag a client whose newer invoice.paid already cleared
  // it (same guard as onInvoice/onSubscription). This is a flag, not a
  // billing-state transition, so it does not stamp lastBillingEventAt:
  // stamping it could drop a later-arriving older invoice.paid.
  if (client.lastBillingEventAt && at < client.lastBillingEventAt) return;
  client.paymentActionRequired = { invoiceId: str(inv.id), url, at };
  await saveClient(kv, client);
  const fr = client.lang === "fr";
  await sendClientEmail(env, {
    purpose: "billing",
    to: client.email,
    subject: fr
      ? "Action requise : confirmez votre carte pour garder votre service actif"
      : "Action needed: confirm your card to keep your service active",
    text: fr
      ? [
          "Bonjour,",
          "",
          "Votre banque demande une confirmation rapide avant que votre dernier paiement WEBAO puisse passer. Rien n'est brisé et aucun frais supplémentaire ne s'applique : Stripe doit simplement confirmer que la carte est bien la vôtre.",
          "",
          `Confirmez ici : ${url}`,
          "",
          "Tant que ce n'est pas confirmé, votre abonnement ne peut pas se renouveler. Merci de le faire dès que possible pour éviter une interruption de service.",
          "",
          "Des questions ? Répondez à ce courriel ou écrivez à billing@webao.ca.",
          "",
          "L'équipe Webao",
        ].join("\n")
      : [
          "Hi,",
          "",
          "Your bank asked for a quick confirmation before your latest WEBAO payment can go through. Nothing is broken and no extra charge applies: Stripe just needs to confirm the card is yours.",
          "",
          `Confirm here: ${url}`,
          "",
          "Until it is confirmed, your subscription cannot renew. Please do it as soon as you can so your service continues without interruption.",
          "",
          "Questions? Reply to this email or write to billing@webao.ca.",
          "",
          "The Webao team",
        ].join("\n"),
  });
}

// ---------------------------------------------------------------------------
// Internal notification (best effort, same pattern as form email copies)
// ---------------------------------------------------------------------------

/**
 * Issue a single-use promotion code for a standalone Website touchup
 * purchase. The code is locked to this buyer's Stripe customer (when
 * known) and capped at one redemption, so "one use only" is enforced by
 * Stripe instead of by process, and the buyer gets the code by email.
 * Best effort: a Stripe or mail failure is logged and reported to the
 * inbox so the code can be issued by hand, and never fails the webhook
 * (the purchase itself already succeeded).
 */
async function issueTouchupCode(env: Env, client: Client, customerId: string): Promise<void> {
  if (!env.STRIPE_SECRET_KEY) return;
  const secretKey = env.STRIPE_SECRET_KEY;
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = `WEBAO-${randomHex(4).toUpperCase()}`;
    const params = new URLSearchParams();
    params.set("promotion[type]", "coupon");
    params.set("promotion[coupon]", TOUCHUP_COUPON_ID);
    params.set("code", code);
    if (customerId) params.set("customer", customerId);
    params.set("max_redemptions", "1");
    params.set("active", "true");
    params.set("metadata[source]", "website-touchup");
    let res: Response;
    try {
      res = await fetch("https://api.stripe.com/v1/promotion_codes", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      });
    } catch (e) {
      console.error("stripe webhook: promotion code create failed", e);
      break;
    }
    if (res.ok) {
      await sendTouchupCodeEmail(env, client, code);
      return;
    }
    // A taken code (or a transient error) is worth one retry with a fresh
    // code; a systematic rejection fails the same way three times and the
    // inbox alert below covers it.
    const detail = await res.text().catch(() => "");
    console.error("stripe webhook: promotion code create failed", res.status, detail);
  }
  await notifyInbox(env, "billing", "Touchup discount code NOT issued", [
    `The Website touchup buyer ${client.email} did not get a discount code: Stripe refused the promotion code three times.`,
    `Issue one by hand: promotion code for coupon ${TOUCHUP_COUPON_ID}, customer ${customerId || "(unknown)"}, max redemptions 1, and email it to the buyer.`,
    `Record: client:${client.id}.`,
  ]);
}

/**
 * Email a buyer their single-use touchup discount code. The code works
 * once, only for this buyer, on any subscription, 15% off the first
 * 3 months. Best effort via SMTP2GO, like the welcome email.
 */
async function sendTouchupCodeEmail(env: Env, client: Client, code: string): Promise<void> {
  const fr = client.lang === "fr";
  await sendClientEmail(env, {
    purpose: "billing",
    to: client.email,
    subject: fr ? "Votre code de rabais WEBAO : 15 % pendant 3 mois" : "Your WEBAO discount code: 15% off for 3 months",
    text: fr
      ? [
          "Bonjour,",
          "",
          "Merci pour votre retouche de site web. Elle donne droit à 15 % de rabais sur n'importe quel abonnement WEBAO pendant les 3 premiers mois.",
          "",
          `Votre code : ${code}`,
          "",
          "Entrez-le au paiement quand vous choisirez votre abonnement. Le code fonctionne une seule fois, et seulement pour vous, alors gardez-le pour vous.",
          "",
          "Des questions ? Répondez à ce courriel ou écrivez à billing@webao.ca.",
          "",
          "L'équipe Webao",
        ].join("\n")
      : [
          "Hi,",
          "",
          "Thanks for your Website touchup. It comes with 15% off any WEBAO subscription for the first 3 months.",
          "",
          `Your code: ${code}`,
          "",
          "Enter it at checkout when you choose your subscription. The code works once, and only for you, so keep it to yourself.",
          "",
          "Questions? Reply to this email or write to billing@webao.ca.",
          "",
          "The Webao team",
        ].join("\n"),
  });
}

/**
 * Welcome email to the new client (best effort, via SMTP2GO; a no-op until
 * SMTP2GO_API_KEY is set). Points at the portal, which is where onboarding
 * happens; the client signs in with this same email address.
 */
async function sendWelcomeEmail(env: Env, client: Client): Promise<void> {
  const fr = client.lang === "fr";
  const link = `https://webao.ca${fr ? "/fr/portail" : "/portal"}`;
  await sendClientEmail(env, {
    purpose: "start",
    to: client.email,
    subject: fr ? "Bienvenue chez WEBAO, voici la suite" : "Welcome to WEBAO, here is what happens next",
    text: fr
      ? [
          "Bonjour,",
          "",
          "Merci pour votre commande. Votre site est maintenant dans notre file de production.",
          "",
          "La prochaine étape est courte : ouvrez votre portail client et remplissez le formulaire de démarrage (vos services, votre secteur, vos heures, votre nom de domaine). La conception commence dès que le formulaire est complet.",
          "",
          `Portail : ${link}`,
          "Entrez l'adresse courriel de votre commande et nous vous enverrons un lien d'accès.",
          "",
          "Des questions ? Répondez à ce courriel ou écrivez à start@webao.ca.",
          "",
          "L'équipe Webao",
        ].join("\n")
      : [
          "Hi,",
          "",
          "Thanks for your order. Your website is now in our production queue.",
          "",
          "The next step is short: open your client portal and fill in the start-up form (your services, your service area, your hours, your domain name). The build starts as soon as the form is complete.",
          "",
          `Portal: ${link}`,
          "Enter the email address from your order and we will send you a sign-in link.",
          "",
          "Questions? Reply to this email or write to start@webao.ca.",
          "",
          "The Webao team",
        ].join("\n"),
  });
}

async function notifyNewClient(env: Env, client: Client): Promise<void> {
  if (!env.EMAIL || isTestMode(env)) return;
  try {
    const lines = [
      `New WEBAO client (created by Stripe checkout).`,
      ``,
      `Email: ${client.email}`,
      client.name ? `Name: ${client.name}` : null,
      `Items: ${client.items.join(", ") || "(none recorded)"}`,
      `Billing: ${client.billingStatus}`,
      client.stripeCustomerId ? `Stripe customer: ${client.stripeCustomerId}` : null,
      client.stripeSubscriptionId ? `Stripe subscription: ${client.stripeSubscriptionId}` : null,
      ``,
      `Record: client:${client.id}, stage: onboarding.`,
    ].filter((l): l is string => l !== null);
    const raw = buildInboxEmail({
      from: "start@webao.ca",
      fromName: "WEBAO",
      subject: `New client: ${client.email}`,
      body: lines.join("\n"),
    });
    const { EmailMessage } = await import("cloudflare:email");
    await env.EMAIL.send(new EmailMessage("start@webao.ca", INBOX_ADDRESS, raw));
  } catch (e) {
    console.error("stripe webhook: new-client notification failed", e);
  }
}

const ALERT_TTL_SEC = 7 * 24 * 60 * 60;

/**
 * One inbox alert per event whose handler throws. Some failures need a
 * human (an identity mismatch on a paid checkout throws "needs review"
 * and records no order), but the only signal used to be Stripe retrying
 * a 500 for days. The alert key keeps those retries from re-alerting;
 * the error still propagates so Stripe keeps retrying the event itself.
 */
async function alertEventFailure(
  kv: KVNamespace,
  env: Env,
  event: StripeEvent,
  error: unknown,
): Promise<void> {
  try {
    const key = "stripe-alert:" + event.id;
    if (await kv.get(key)) return;
    await putJson(kv, key, { type: event.type, at: Date.now() }, ALERT_TTL_SEC);
    await notifyInbox(env, "billing", `Stripe webhook event failed: ${event.type}`, [
      "A Stripe webhook event threw while handling, so it was not recorded as done. Stripe keeps retrying it; this alert is sent once per event.",
      "",
      `Event: ${event.id}`,
      `Type: ${event.type}`,
      `Error: ${error instanceof Error ? error.message : String(error)}`,
      "",
      "If this is a checkout, the buyer may have paid without the order being recorded. Check the event in the Stripe Dashboard (Developers, then Webhooks) and the client record before the retries run out.",
    ]);
  } catch (e) {
    console.error("stripe webhook: failure alert failed", e);
  }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export async function handleStripeWebhook(req: Request, env: Env): Promise<Response> {
  if (isTestMode(env)) return json({ ok: false, error: "Webhooks are disabled on the test site" }, 503);
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return json({ ok: false, error: "Webhook not configured" }, 503);
  const kv = env.WEBAO_KV;

  // Stripe events are tens of KB; refuse absurd bodies before reading and
  // HMACing all of them (the old code read an unbounded body first).
  const contentLength = req.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > 1_000_000) {
    return err("Payload too large", 413);
  }

  const rawBody = await req.text();
  const ok = await verifyStripeSignature(rawBody, req.headers.get("stripe-signature"), secret);
  if (!ok) return err("Invalid signature", 400);

  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return err("Invalid payload", 400);
  }
  if (!event.id || !event.type || !event.data?.object) return err("Invalid event", 400);

  // Idempotency: Stripe delivers at least once. Claim the event BEFORE
  // handling (60s TTL): a concurrent second delivery sees the claim and
  // answers 503, so Stripe retries it after this run finishes instead of
  // racing the client-create path. After handling, the key is overwritten
  // with the 30-day completed marker, which answers duplicate:true.
  const dedupeKey = "stripe-event:" + event.id;
  const existing = await kv.get(dedupeKey);
  if (existing !== null) {
    let processing = false;
    try {
      processing = (JSON.parse(existing) as { processing?: boolean }).processing === true;
    } catch {
      processing = false;
    }
    if (processing) return json({ ok: false, error: "Event already being processed" }, 503);
    return json({ ok: true, received: true, duplicate: true });
  }
  await putJson(kv, dedupeKey, { type: event.type, at: Date.now(), processing: true }, CLAIM_TTL_SEC);

  try {
    if(env.PORTAL_DB){
      await billingEvent(env,event.type,event.data.object,event.created*1000)
      const customer=str(event.data.object.customer)
      if(customer&&event.type.startsWith("customer.subscription.")){
        const owner=await first(env,"SELECT client FROM customers WHERE customer=?",customer)
        if(owner){
          const profile=await getClient(kv,owner.client)
          if(profile?.stripeCustomerId!==customer){
            await putJson(kv,dedupeKey,{type:event.type,at:Date.now()},EVENT_TTL_SEC)
            return json({ok:true,received:true})
          }
        }
      }
    }
    switch (event.type) {
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.completed":
        if((env.PORTAL_DB||event.data.object.payment_status)&&event.data.object.payment_status!=="paid"&&event.data.object.payment_status!=="no_payment_required")break;
        await onCheckoutCompleted(kv, env, event);
        break;
      case "invoice.paid":
        await onInvoice(kv, event, true);
        break;
      case "invoice.payment_failed":
        await onInvoice(kv, event, false);
        break;
      case "customer.subscription.updated":
        await onSubscription(kv, event, false);
        break;
      case "customer.subscription.deleted":
        await onSubscription(kv, event, true);
        break;
      case "checkout.session.expired":
        await onCheckoutExpired(kv, event);
        break;
      case "charge.dispute.created":
        await onDisputeCreated(kv, env, event);
        break;
      case "invoice.payment_action_required":
        await onPaymentActionRequired(kv, env, event);
        break;
      default:
        break; // Acknowledged, nothing to mirror.
    }
  } catch (e) {
    await alertEventFailure(kv, env, event, e);
    throw e;
  }
  await putJson(kv, dedupeKey, { type: event.type, at: Date.now() }, EVENT_TTL_SEC);
  return json({ ok: true, received: true });
}
