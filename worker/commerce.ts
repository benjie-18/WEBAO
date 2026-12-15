import { first, rows, transact } from "./ledger";
import { getClient, type Client } from "./clients";
import { invite } from "./password";
import { PRICE_MAP, PRODUCT_NAMES, intervalOf } from "./checkout";
import { cartProducts } from "../src/lib/cart-catalog";
import {
  BUNDLE_COMPONENTS,
  INCLUDED_IN_PLAN,
  AI_INDIVIDUALS,
  findConflicts,
  type RuleItem,
} from "../src/lib/cart-rules";
import { isTestMode } from "./util";
type Data = Record<string, any>;
const french: Record<string, string> = {
  booking: "Réservation en ligne",
  review: "Collecte d’avis",
  quotephoto: "Photos pour soumission",
  report: "Rapport mensuel",
  localseo: "Référencement local",
  aichat: "Réception en ligne",
  admin: "Panneau de gestion",
  email: "Courriel professionnel",
  extrapage: "Page supplémentaire",
  priority: "Soutien prioritaire",
  "website-touchup": "Retouche du site",
  "ai-followup": "Suivi intelligent",
  "ai-receptionist": "Réception IA",
  "ai-pack": "Forfait IA",
  ecommerce: "Boutique en ligne",
  "seo-blog": "Blogue SEO",
};
export function product(key: string) {
  return key.replace(/-(month|year|onetime|one-time)$/, "");
}
export function label(key: string, fr: boolean) {
  const p = product(key);
  return (fr && french[p]) || PRODUCT_NAMES[p] || p;
}
export function website(keys: string[]) {
  return keys.some((k) => ["launch", "grow", "scale", "growth-engine", "growth-bundle"].includes(product(k)));
}
function included(p: string): string[] {
  const parts = [
    ...(BUNDLE_COMPONENTS[p] || []),
    ...(INCLUDED_IN_PLAN[p] || []),
    ...(p === "ai-pack" ? AI_INDIVIDUALS : []),
  ];
  return [...new Set([...parts, ...parts.flatMap((x) => INCLUDED_IN_PLAN[x] || [])])];
}
export async function stripe(env: Env, path: string, params?: URLSearchParams, key?: string) {
  if (!env.STRIPE_SECRET_KEY || isTestMode(env)) throw Error("Payments unavailable");
  const res = await fetch("https://api.stripe.com/v1/" + path, {
    method: params ? "POST" : "GET",
    body: params,
    headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY, ...(key ? { "Idempotency-Key": key } : {}) },
  });
  if (!res.ok) throw Error("Stripe request failed " + res.status);
  return (await res.json()) as Data;
}
function priceKey(id: string, keys: string[]) {
  return keys.find((k) => PRICE_MAP[k] === id) || Object.keys(PRICE_MAP).find((k) => PRICE_MAP[k] === id);
}
export async function checkoutLines(env: Env, s: Data) {
  const keys: string[] = (s.metadata?.order_keys || s.metadata?.items || "").split(",").filter(Boolean);
  const lines: Data[] = [];
  let cursor = "";
  do {
    const page = await stripe(
      env,
      "checkout/sessions/" + encodeURIComponent(s.id) + "/line_items?limit=100" + cursor,
    );
    for (const item of page.data) {
      const price = item.price || {};
      const key =
        priceKey(price.id, keys) ||
        (s.metadata?.offer ? keys[0] : undefined) ||
        (keys.length === page.data.length ? keys[lines.length] : undefined) ||
        "private-" + price.id;
      lines.push({
        key,
        title: item.description,
        price: price.id,
        unit: price.unit_amount,
        term: price.recurring?.interval || "onetime",
        total: item.amount_total,
        subtotal: item.amount_subtotal,
        tax: item.amount_tax,
        discount: item.amount_discount,
        quantity: item.quantity,
      });
    }
    cursor = page.has_more ? "&starting_after=" + encodeURIComponent(page.data.at(-1).id) : "";
  } while (cursor);
  if (!lines.length) throw Error("Empty checkout");
  return lines;
}
export async function recordOrder(
  env: Env,
  c: Client,
  s: Data,
  lines: Data[],
  at: number,
  historical = false,
) {
  const offer = s.metadata?.offer || "";
  const [created] = await transact(
    env,
    [
      "INSERT OR IGNORE INTO orders(id,client,created,total,currency,lines,subscription,payment,invoice,receipt,offer,mail) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
      s.id,
      c.id,
      at,
      s.amount_total,
      s.currency,
      JSON.stringify(lines),
      s.subscription || "",
      s.payment_intent || "",
      s.invoice || "",
      "",
      offer,
      historical ? "imported" : "pending",
    ],
    ["UPDATE entries SET state='purchased',session=?,hold=0 WHERE id=? AND client=?", s.id, offer, c.id],
    ["INSERT OR IGNORE INTO identities VALUES(?,?)", c.email, c.id],
    ["UPDATE checkout_checks SET completed=? WHERE session=?", at, s.id],
  );
  if (created.length && !historical) await deliver(env, c, s.id);
  return !!created.length;
}
export async function deliver(env: Env, c: Client, id: string) {
  const o = await first(
    env,
    "UPDATE orders SET retry=?,attempt=attempt+1 WHERE id=? AND client=? AND mail='pending' AND retry<=? RETURNING *",
    Date.now() + 600000,
    id,
    c.id,
    Date.now(),
  );
  if (!o) return false;
  const fr = c.lang === "fr";
  const summary = [
    fr ? "Merci pour votre commande!" : "Thank you for your order!",
    ...JSON.parse(o.lines).map(
      (l: Data) => "• " + (PRODUCT_NAMES[product(l.key)] ? label(l.key, fr) : l.title),
    ),
    new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", { style: "currency", currency: o.currency }).format(
      o.total / 100,
    ),
  ].join("\n");
  // A delayed retry must keep the first checkout's welcome identity.
  const initial = await first(env, "SELECT id FROM orders WHERE client=? ORDER BY rowid LIMIT 1", c.id);
  const sent = await invite(env, c, {
    summary,
    purpose: !o.offer && initial?.id === id ? "start" : "billing",
  });
  await rows(
    env,
    "UPDATE orders SET mail=? WHERE id=?",
    sent ? "sent" : o.attempt >= 5 ? "failed" : "pending",
    id,
  );
  return sent;
}
export async function maintenance(env: Env) {
  if (!env.PORTAL_DB || isTestMode(env)) return;
  await transact(
    env,
    ["DELETE FROM sessions WHERE expires<?", Date.now()],
    ["DELETE FROM challenges WHERE expires<?", Date.now()],
    ["DELETE FROM locks WHERE until<?", Date.now()],
  );
  for (const o of await rows(
    env,
    "SELECT id,client FROM orders WHERE mail='pending' AND retry<=? LIMIT 10",
    Date.now(),
  )) {
    const c = await getClient(env.WEBAO_KV, o.client);
    if (c) await deliver(env, c, o.id);
  }
}
export async function billingEvent(env: Env, type: string, obj: Data, at: number) {
  if (
    [
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
    ].includes(type)
  ) {
    const sub = type.endsWith(".deleted")
      ? obj
      : await stripe(env, "subscriptions/" + encodeURIComponent(obj.id));
    const items = sub.items?.data || [];
    await rows(
      env,
      "INSERT INTO subscriptions VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,updated=excluded.updated,until=excluded.until,ending=excluded.ending,products=excluded.products WHERE updated<=excluded.updated",
      sub.id,
      sub.status,
      at,
      sub.cancel_at || sub.current_period_end || items[0]?.current_period_end || 0,
      sub.cancel_at_period_end ? 1 : 0,
      JSON.stringify(items.map((i: Data) => i.price?.id)),
    );
  } else if (type === "invoice.payment_failed" || type === "invoice.payment_action_required") {
    const sub = obj.subscription || obj.parent?.subscription_details?.subscription;
    if (sub) await billingEvent(env, "customer.subscription.updated", { id: sub }, at);
  } else if (type === "invoice.paid") {
    const sub = obj.subscription || obj.parent?.subscription_details?.subscription;
    if (sub && (await first(env, "SELECT 1 FROM subscriptions WHERE id=? AND status='past_due'", sub)))
      await billingEvent(env, "customer.subscription.updated", { id: sub }, at);
    if (sub)
      await rows(
        env,
        "INSERT OR REPLACE INTO invoices VALUES(?,?,?,?,?,?,?)",
        obj.id,
        sub,
        obj.created * 1000,
        obj.amount_paid,
        obj.currency,
        obj.hosted_invoice_url || "",
        obj.payment_intent || obj.payments?.data?.[0]?.payment?.payment_intent || "",
      );
  } else if (type === "charge.succeeded" && obj.payment_intent && obj.receipt_url) {
    await rows(env, "INSERT OR REPLACE INTO receipts VALUES(?,?)", obj.payment_intent, obj.receipt_url);
  } else if (type === "charge.refunded" && obj.payment_intent) {
    await rows(
      env,
      "INSERT INTO refunds VALUES(?,?) ON CONFLICT(payment) DO UPDATE SET amount=max(amount,excluded.amount)",
      obj.payment_intent,
      obj.amount_refunded,
    );
  }
}
export async function dashboard(env: Env, c: Client, admin = false) {
  const fr = c.lang === "fr",
    now = Date.now();
  const [orders, renewals, entries, dismissed, credentials] = await transact(
    env,
    [
      `SELECT o.*,s.status,s.until,s.ending,s.products,coalesce(nullif(i.receipt,''),rc.link) AS link,r.amount AS refunded FROM orders o LEFT JOIN subscriptions s ON s.id=o.subscription LEFT JOIN invoices i ON i.id=o.invoice LEFT JOIN receipts rc ON rc.payment=o.payment LEFT JOIN refunds r ON r.payment=coalesce(nullif(o.payment,''),i.payment) WHERE o.client=? ORDER BY o.created DESC`,
      c.id,
    ],
    [
      `SELECT i.*,r.amount AS refunded FROM invoices i LEFT JOIN refunds r ON i.payment=r.payment WHERE EXISTS(SELECT 1 FROM orders o WHERE o.subscription=i.subscription AND o.client=?) AND NOT EXISTS(SELECT 1 FROM orders WHERE invoice=i.id) ORDER BY created DESC`,
      c.id,
    ],
    ["SELECT * FROM entries WHERE client=? ORDER BY created DESC", c.id],
    ["SELECT offer FROM dismissed WHERE client=?", c.id],
    ["SELECT changed FROM credentials WHERE client=?", c.id],
  );
  const services: Data[] = [],
    seen = new Set<string>(),
    history: Data[] = [];
  function add(key: string, title: string, extra: Data) {
    services.push({ key, title, includes: included(product(key)).map((x) => label(x, fr)), ...extra });
  }
  for (const o of orders) {
    const lines: Data[] = JSON.parse(o.lines);
    for (const l of lines) {
      seen.add(l.key);
      if (PRODUCT_NAMES[product(l.key)] && !o.offer?.startsWith("of_")) l.title = label(l.key, fr);
      if (l.term === "onetime") {
        if (!o.refunded || o.refunded < o.total)
          add(l.key, l.title, { term: l.term, created: o.created, amount: l.total, currency: o.currency });
      } else if (!o.status || ["active", "past_due", "trialing"].includes(o.status)) {
        const prices: string[] = JSON.parse(o.products || "[]");
        if (!prices.length || prices.includes(l.price))
          add(l.key, l.title, {
            term: l.term,
            amount: l.unit,
            currency: o.currency,
            until: (o.until || 0) * 1000,
            ending: o.ending,
            status: o.status || "active",
          });
      }
    }
    for (const id of JSON.parse(o.products || "[]")) {
      if (lines.some((l) => l.price === id)) continue;
      const key = priceKey(id, []);
      if (key && ["active", "past_due", "trialing"].includes(o.status))
        add(key, label(key, fr), {
          term: intervalOf(key),
          until: o.until * 1000,
          ending: o.ending,
          status: o.status,
        });
    }
    history.push({
      created: o.created,
      lines,
      total: o.total,
      currency: o.currency,
      receipt: o.link || o.receipt,
      refunded: o.refunded,
      status: o.status,
      ...(admin ? { id: o.id, mail: o.mail, subscription: o.subscription } : {}),
    });
  }
  for (const i of renewals)
    history.push({
      created: i.created,
      total: i.total,
      currency: i.currency,
      receipt: i.receipt,
      refunded: i.refunded,
      lines: [{ title: fr ? "Renouvellement" : "Renewal" }],
    });
  for (const key of c.items || [])
    if (!seen.has(key) && !(c.billingStatus === "canceled" && intervalOf(key) !== "one-time"))
      add(key, label(key, fr), { legacy: true });
  const live = entries.filter((e) => e.state === "active" && (!e.expires || e.expires > now));
  for (const e of live)
    if (e.kind === "grant")
      add(e.product || e.id, e.title, { manual: true, detail: e.detail, expires: e.expires });
  const owned = services.map((s) => product(s.key));
  const expanded = new Set([...owned, ...owned.flatMap(included)]);
  const rule = (p: string): RuleItem => ({
    product: p,
    type: cartProducts[p]?.type === "plan" ? "plan" : "addon",
    interval: "month",
  });
  function eligible(p: string) {
    if (!p) return true;
    if (expanded.has(p) || included(p).some((k) => expanded.has(k))) return false;
    if (website([p]) && website(owned)) return false;
    return !findConflicts([...new Set(owned)].map(rule).concat(rule(p))).some((conflict) =>
      conflict.products.includes(p),
    );
  }
  const offers: Data[] = [];
  const hidden = new Set(dismissed.map((d) => d.offer));
  function suggest(e: Data) {
    if (
      hidden.has(e.id) ||
      (e.id.startsWith("rec_") && hidden.has("automatic")) ||
      !eligible(e.product) ||
      offers.some((o) => e.product && o.product === e.product)
    )
      return;
    offers.push({
      id: e.id,
      product: e.product,
      title: e.title,
      detail: e.detail,
      cents: e.cents,
      term: e.term,
      expires: e.expires,
    });
  }
  for (const e of live) if (e.kind === "offer") suggest(e);
  const picks = website(owned)
    ? [
        [
          "booking",
          "Turn visits into appointments, even after hours.",
          "Recevez des réservations même après la fermeture.",
        ],
        [
          "localseo",
          "Help nearby customers find your business.",
          "Aidez les clients du quartier à vous trouver.",
        ],
        [
          "review",
          "Invite happy customers to share their experience.",
          "Invitez vos clients satisfaits à laisser un avis.",
        ],
        ["aichat", "Answer visitor questions around the clock.", "Répondez aux questions jour et nuit."],
      ]
    : [
        [
          "launch",
          "Give your business a dedicated home online.",
          "Offrez une vitrine en ligne à votre entreprise.",
        ],
      ];
  for (const [p, en, frText] of picks)
    if (offers.length < 3 && PRICE_MAP[p + "-month"])
      suggest({
        id: "rec_" + p,
        product: p,
        title: label(p, fr),
        detail: fr ? frText : en,
        cents: cartProducts[p].monthCents,
        term: "month",
      });
  const blocked =
    c.source === "verification" ||
    c.disputeFlag ||
    c.paymentActionRequired ||
    services.some((s) => s.status === "past_due") ||
    c.billingStatus === "past_due";
  return {
    history: history.sort((a, b) => b.created - a.created),
    services,
    offers: blocked ? [] : offers,
    hasPassword: !!credentials.length,
    hasWebsite:
      website(owned) || (c.source !== "manual" && !c.items?.length && !services.length && !orders.length),
    ...(admin
      ? {
          entries,
          activity: await rows(env, "SELECT * FROM activity WHERE client=? ORDER BY id DESC LIMIT 50", c.id),
          hidden: [...hidden],
        }
      : {}),
  };
}
