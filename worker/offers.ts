import { first, rows, transact, limit } from "./ledger";
import { checkoutLines, recordOrder, dashboard, deliver, stripe, billingEvent } from "./commerce";
import { invite } from "./password";
import { getClient, createClient, findClientByEmail } from "./clients";
import { clientForSession, sessionViaAdmin } from "./portal";
import { EMAIL_RE, err, json, originAllowed, readJson, isTestMode } from "./util";
import { PRICE_MAP, PRODUCT_NAMES } from "./checkout";
const active = "(expires=0 OR expires>?)";
export async function manage(req: Request, env: Env, url: URL) {
  if (!env.PORTAL_DB) return err("Storage unavailable", 503);
  const id = url.searchParams.get("client") || "";
  if (!id && req.method === "POST") {
    const b = (await readJson(req).catch(() => null)) as Record<string, unknown>;
    const email = String(b?.email || "")
      .trim()
      .toLowerCase();
    if (b?.action !== "create" || !EMAIL_RE.test(email) || email.length > 200) return err("Check email");
    if (
      (await findClientByEmail(env.WEBAO_KV, email, { strict: true })) ||
      (await first(env, "SELECT 1 FROM identities WHERE email=?", email))
    )
      return err("This client already exists", 409);
    const c = await createClient(env.WEBAO_KV, {
      email,
      business: String(b.business || "")
        .trim()
        .slice(0, 120),
      lang: b.lang === "fr" ? "fr" : "en",
      source: "manual",
    });
    await transact(
      env,
      ["INSERT INTO identities VALUES(?,?)", email, c.id],
      ["INSERT INTO activity(client,at,action,item) VALUES(?,?,?,?)", c.id, Date.now(), "create", email],
    );
    return json({ ok: true, id: c.id });
  }
  if (!id && req.method === "GET") {
    const [stats, latest] = await transact(
      env,
      [
        `SELECT count(*) AS orders,coalesce(sum(total),0) AS gross,sum(mail='failed') AS failed,sum(offer!='') AS converted,(SELECT count(*) FROM entries WHERE kind='offer' AND state='active' AND ${active}) AS live FROM orders WHERE currency='cad' AND NOT EXISTS(SELECT 1 FROM checkout_checks WHERE session=orders.id)`,
        Date.now(),
      ],
      [
        `SELECT i.email,o.total,o.created,o.mail,o.offer FROM orders o JOIN identities i ON o.client=i.client WHERE currency='cad' AND NOT EXISTS(SELECT 1 FROM checkout_checks WHERE session=o.id) ORDER BY created DESC LIMIT 15`,
      ],
    );
    const webhook = await first(env,"SELECT status,checked FROM provider_status WHERE provider='stripe'");
    return json({ ok: true, ...stats[0], latest, webhook });
  }
  const c = await getClient(env.WEBAO_KV, id);
  if (!c) return err("Client missing", 404);
  const now = Date.now();
  if (req.method === "POST") {
    const b = (await readJson(req).catch(() => null)) as Record<string, unknown>;
    if (!b) return err("Invalid request");
    const action = String(b.action),
      item = String(b.item || ""),
      reason = String(b.reason || "")
        .trim()
        .slice(0, 220);
    let audit = item;
    if (["offer", "grant"].includes(action)) {
      const title = String(b.title || "").trim(),
        detail = String(b.detail || "").trim(),
        product = String(b.product || ""),
        expires = Number(b.expires || 0),
        term = String(b.term || "onetime"),
        cents = action === "grant" ? 0 : Number(b.cents);
      if (
        !title ||
        title.length > 100 ||
        detail.length > 600 ||
        !Number.isSafeInteger(expires) ||
        (expires && expires <= now) ||
        !["month", "year", "onetime"].includes(term) ||
        !Number.isSafeInteger(cents) ||
        cents > 99999999 ||
        (action === "offer" && cents < 50) ||
        (product && !Object.hasOwn(PRODUCT_NAMES, product))
      )
        return err("Check title, amount and expiry");
      if (!/^[a-f0-9-]{36}$/.test(item)) return err("Missing request ID");
      const key = (action === "offer" ? "of_" : "gr_") + item;
      const [added] = await transact(
        env,
        [
          "INSERT OR IGNORE INTO entries(id,client,kind,title,detail,product,cents,term,expires,state,created) VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
          key,
          id,
          action,
          title,
          detail,
          product,
          cents,
          term,
          expires,
          b.draft && action === "offer" ? "draft" : "active",
          now,
        ],
        [
          "INSERT INTO activity(client,at,action,item) SELECT ?,?,?,? WHERE changes()>0",
          id,
          now,
          action,
          title + " · " + reason,
        ],
      );
      if (!added.length) return err("Already saved", 409);
    } else {
      if (action === "invite") {
        if (!(await limit(env, "staff:" + id, 3, 600)) || !(await invite(env, c)))
          return err("Email unavailable or recently sent", 429);
      } else if (action === "signout") {
        await rows(env, "DELETE FROM sessions WHERE client=?", id);
      } else if (action === "retry") {
        const retry = await first(
          env,
          "UPDATE orders SET mail='pending',retry=0,attempt=0 WHERE id=? AND client=? AND mail='failed' RETURNING id",
          item,
          id,
        );
        if (!retry) return err("Order not available", 409);
        await deliver(env, c, item);
      } else if (action === "sync") {
        if (!c.stripeCustomerId || (item && !/^cs_[a-zA-Z0-9_]+$/.test(item)))
          return err("Invalid customer or cursor");
        const page = await stripe(
          env,
          "checkout/sessions?limit=5&customer=" +
            encodeURIComponent(c.stripeCustomerId) +
            (item ? "&starting_after=" + item : ""),
        );
        let imported = 0;
        for (const s of page.data) {
          if (
            s.payment_status !== "paid" ||
            s.customer !== c.stripeCustomerId ||
            (s.customer_details?.email || s.customer_email || "").trim().toLowerCase() !== c.email ||
            (typeof s.metadata?.client === "string" && s.metadata.client.startsWith("cl_") && s.metadata.client !== c.id)
          )
            continue;
          if (s.subscription)
            await billingEvent(env, "customer.subscription.updated", { id: s.subscription }, Date.now());
          if (await first(env, "SELECT 1 FROM orders WHERE id=?", s.id)) continue;
          if (await recordOrder(env, c, s, await checkoutLines(env, s), s.created * 1000, true)) imported++;
        }
        await rows(
          env,
          "INSERT INTO activity(client,at,action,item) VALUES(?,?,?,?)",
          id,
          now,
          "sync",
          String(imported),
        );
        return json({
          ok: true,
          next: page.has_more ? page.data.at(-1)?.id : null,
          imported,
          ...(page.has_more
            ? {}
            : { ...(await dashboard(env, c, true)), linked: true, products: PRODUCT_NAMES }),
        });
      } else if (action === "import") {
        if (!/^cs_[a-zA-Z0-9_]+$/.test(item)) return err("Enter the Stripe checkout session ID");
        const s = await stripe(env, "checkout/sessions/" + item);
        if (
          s.payment_status !== "paid" ||
          (s.customer_details?.email || s.customer_email || "").trim().toLowerCase() !== c.email ||
          (typeof s.metadata?.client === "string" && s.metadata.client.startsWith("cl_") && s.metadata.client !== id) ||
          (s.customer && c.stripeCustomerId && s.customer !== c.stripeCustomerId)
        )
          return err("Payment or owner mismatch", 409);
        if (s.subscription)
          await billingEvent(env, "customer.subscription.updated", { id: s.subscription }, now);
        if (!(await recordOrder(env, c, s, await checkoutLines(env, s), s.created * 1000, true)))
          return err("Already imported", 409);
      } else if (action === "hide-auto") {
        await rows(env, "INSERT OR IGNORE INTO dismissed VALUES(?,'automatic')", id);
      } else if (action === "restore") {
        await rows(env, "DELETE FROM dismissed WHERE client=?", id);
      } else if (["pause", "publish", "revoke"].includes(action)) {
        const e = await first(env, "SELECT * FROM entries WHERE client=? AND id=?", id, item);
        if (
          !e ||
          e.state === "purchased" ||
          e.state === "revoked" ||
          (e.kind === "grant" && action !== "revoke")
        )
          return err("Cannot change this item", 409);
        if (action === "revoke" && !reason) return err("Enter a reason");
        if (e.hold > now) return err("Checkout in progress. Try again after it expires.", 409);
        const updated = await first(
          env,
          "UPDATE entries SET state=? WHERE client=? AND id=? AND state=? AND hold<=? RETURNING id",
          action === "pause" ? "paused" : action === "publish" ? "active" : "revoked",
          id,
          item,
          e.state,
          now,
        );
        if (!updated) return err("Refresh and try again", 409);
        audit = e.title;
      } else return err("Unknown action");
      await rows(
        env,
        "INSERT INTO activity(client,at,action,item) VALUES(?,?,?,?)",
        id,
        now,
        action,
        audit + " " + reason,
      );
    }
  }
  return json({
    ok: true,
    ...(await dashboard(env, c, true)),
    linked: !!c.stripeCustomerId,
    products: PRODUCT_NAMES,
  });
}
export async function offerAction(req: Request, env: Env) {
  if (!env.PORTAL_DB || !originAllowed(req, true, env) || (await sessionViaAdmin(req, env)))
    return err("Forbidden", 403);
  const c = await clientForSession(req, env);
  if (!c) return err("Sign in", 401);
  const body = (await readJson(req).catch(() => null)) as { id: string; action: string };
  const e = (await dashboard(env, c)).offers.find((o) => o.id === body?.id);
  if (!e) return err("Offer no longer available", 409);
  if (body.action === "dismiss") {
    await rows(env, "INSERT OR IGNORE INTO dismissed VALUES(?,?)", c.id, e.id);
    return json({ ok: true });
  }
  if (body.action !== "buy" || isTestMode(env) || c.test) return err("Checkout unavailable", 409);
  const now = Date.now(),
    hold = now + 1920000,
    custom = e.id.startsWith("of_");
  if (e.expires && e.expires < hold) return err("Offer expires too soon", 409);
  const lock = "checkout:" + c.id + ":" + e.id;
  const reservation = custom
    ? await first(
        env,
        "UPDATE entries SET hold=? WHERE id=? AND client=? AND hold<=? AND state='active' RETURNING id",
        hold,
        e.id,
        c.id,
        now,
      )
    : await first(
        env,
        "INSERT INTO locks VALUES(?,?) ON CONFLICT(id) DO UPDATE SET until=excluded.until WHERE until<=? RETURNING id",
        lock,
        hold,
        now,
      );
  const fr = c.lang === "fr",
    base = "https://webao.ca" + (fr ? "/fr" : ""),
    portal = base + (fr ? "/portail/" : "/portal/");
  const key = (e.product || e.id) + "-" + e.term;
  const params = new URLSearchParams({
    mode: e.term === "onetime" ? "payment" : "subscription",
    success_url: base + "/checkout/success/?portal=1&session_id={CHECKOUT_SESSION_ID}",
    cancel_url: portal,
    "line_items[0][quantity]": "1",
    "metadata[offer]": e.id,
    "metadata[client]": c.id,
    "metadata[items]": key,
    "metadata[lang]": fr ? "fr" : "en",
    locale: fr ? "fr" : "en",
  });
  if (c.stripeCustomerId) params.set("customer", c.stripeCustomerId);
  else params.set("customer_email", c.email);
  if (custom) {
    params.set("line_items[0][price_data][currency]", "cad");
    params.set("line_items[0][price_data][unit_amount]", String(e.cents));
    params.set("line_items[0][price_data][product_data][name]", e.title);
    if (e.term !== "onetime") params.set("line_items[0][price_data][recurring][interval]", e.term);
  } else params.set("line_items[0][price]", PRICE_MAP[key]);
  const expires = reservation
    ? hold
    : (custom
        ? await first(
            env,
            "SELECT hold AS t FROM entries WHERE id=? AND client=? AND state=?",
            e.id,
            c.id,
            "active",
          )
        : await first(env, "SELECT until AS t FROM locks WHERE id=?", lock)
      )?.t;
  if (!expires || expires <= now) return err("Offer changed", 409);
  params.set("expires_at", String(Math.floor(expires / 1000) - 30));
  const session = await stripe(env, "checkout/sessions", params, lock + ":" + expires);
  return json({ ok: true, url: session.url });
}
