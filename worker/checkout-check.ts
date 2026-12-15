// A D1 operator can authorize a single no-charge checkout by storing the
// SHA-256 digest of a short-lived random ticket and the approved test inbox.
// It cannot supply prices, catalog products, session credentials or recipients.
import { first } from "./ledger";
import { stripe } from "./commerce";
import { findClientByEmail } from "./clients";
import { err, json, originAllowed, readJson, sha256Hex, isTestMode } from "./util";

export async function checkoutCheck(req: Request, env: Env) {
  if (!env.PORTAL_DB || isTestMode(env) || !originAllowed(req, true, env)) return err("Unavailable", 403);
  const body = (await readJson(req).catch(() => null)) as { ticket?: string } | null;
  if (typeof body?.ticket !== "string" || !/^[0-9a-f]{64}$/.test(body.ticket))
    return err("Invalid ticket", 400);
  const digest = await sha256Hex(body.ticket);
  const check = await first(
    env,
    "SELECT email FROM checkout_checks WHERE ticket=? AND expires>? AND completed IS NULL",
    digest,
    Date.now(),
  );
  if (!check) return err("Unavailable", 404);
  if (await findClientByEmail(env.WEBAO_KV, check.email, { strict: true }))
    return err("Use an unused test address", 409);
  const params = new URLSearchParams({
    mode: "payment",
    customer_email: check.email,
    success_url: "https://webao.ca/checkout/success/?portal=1&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: "https://webao.ca/portal/",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "cad",
    "line_items[0][price_data][unit_amount]": "0",
    "line_items[0][price_data][product_data][name]": "WEBAO checkout verification · no service or charge",
    "metadata[verification]": digest,
    "metadata[items]": "verification-onetime",
    "metadata[lang]": "en",
  });
  const session = await stripe(env, "checkout/sessions", params, "verify-" + digest);
  if (!session.id || session.amount_total !== 0 || !session.url?.startsWith("https://checkout.stripe.com/"))
    return err("Check unavailable", 502);
  const stored = await first(
    env,
    "UPDATE checkout_checks SET session=? WHERE ticket=? AND completed IS NULL AND (session IS NULL OR session=?) RETURNING session",
    session.id,
    digest,
    session.id,
  );
  return stored ? json({ ok: true, url: session.url }) : err("Already used", 409);
}
