import { first, rows } from "./ledger";
import { isTestMode } from "./util";

const events = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
  "charge.succeeded",
  "charge.refunded",
  "charge.dispute.created",
];

// Read-only provider check. Keep keys, endpoint IDs and other sites' configuration out of storage.
export async function checkWebhook(env: Env) {
  if (!env.PORTAL_DB || !env.STRIPE_SECRET_KEY || isTestMode(env)) return;
  const now = Date.now();
  if (
    !(await first(
      env,
      `INSERT INTO provider_status VALUES('stripe',?,'checking')
    ON CONFLICT(provider) DO UPDATE SET checked=excluded.checked
    WHERE checked<? RETURNING checked`,
      now,
      now - 3600000,
    ))
  )
    return;
  let status = "unavailable";
  try {
    const r = await fetch("https://api.stripe.com/v1/webhook_endpoints?limit=100", {
      headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY },
    });
    if (r.ok) {
      type Endpoint = { url: string; status: string; livemode: boolean; enabled_events: string[] };
      const page = (await r.json()) as { data: Endpoint[]; has_more: boolean };
      const matching = page.data.filter(
        (e) => e.url === "https://webao.ca/api/stripe/webhook" && e.livemode && e.status === "enabled",
      );
      const missing = events.filter(
        (name) => !matching.some((e) => e.enabled_events.includes("*") || e.enabled_events.includes(name)),
      );
      status = !matching.length
        ? page.has_more
          ? "incomplete"
          : "no live endpoint"
        : missing.length
          ? "missing " + missing.join(", ")
          : "enabled";
    } else status = "HTTP " + r.status;
  } catch {
    /* Retry on the next hourly check. */
  }
  await rows(env, "UPDATE provider_status SET status=? WHERE provider='stripe' AND checked=?", status, now);
}
