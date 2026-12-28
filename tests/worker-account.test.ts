import { DatabaseSync } from "node:sqlite";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index";
import { readFileSync } from "node:fs";
import { first, rows } from "../worker/ledger";
import { createClient, findClientByEmail } from "../worker/clients";
import { dashboard, recordOrder, billingEvent, maintenance } from "../worker/commerce";
import { startAdminViewSession, startSession } from "../worker/portal";
import { issueToken } from "../worker/auth";
import { PRICE_MAP } from "../worker/checkout";
import { envOf, memoryKV, apiRequest, apiGet, bodyOf } from "./helpers";

const email = "buyer@example.ca",
  password = "a long test passphrase";
function fixture(t: any) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_portal.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0002_checkout_checks.sql", import.meta.url), "utf8"));
  const { kv } = memoryKV();
  const env = envOf(kv, {
    PORTAL_DB: {
      prepare(sql: string) {
        const statement = db.prepare(sql);
        const bind =
          (...args: any[]) =>
          () => ({ results: statement.all(...args) });
        return Object.assign(bind(), { bind });
      },
      batch(queries: Array<() => unknown>) {
        db.exec("BEGIN");
        try {
          const results = queries.map((query) => query());
          db.exec("COMMIT");
          return results;
        } catch (e) {
          db.exec("ROLLBACK");
          throw e;
        }
      },
    },
    SMTP2GO_API_KEY: "testing",
    STRIPE_SECRET_KEY: "testing",
    STRIPE_WEBHOOK_SECRET: "testing",
  });
  const requests: any[] = [],
    mail: string[] = [],
    senders: string[] = [];
  const real = global.fetch;
  global.fetch = async (url, init) => {
    if (String(url).includes("smtp2go")) {
      const message = JSON.parse(String(init?.body));
      senders.push(message.sender);
      mail.push(message.text_body);
      if (message.html_body) assert.ok(message.html_body.includes("mailto:" + message.sender.slice(7, -1)));
      return Response.json({ data: { succeeded: 1 } });
    }
    if (String(url).includes("/line_items"))
      return Response.json({
        data: [
          {
            description: "Grow",
            price: { id: PRICE_MAP["grow-month"], recurring: { interval: "month" } },
            amount_total: 14999,
          },
        ],
      });
    if (String(url).includes("stripe.com/v1/checkout/sessions")) {
      requests.push(new URLSearchParams(String(init?.body)));
      return Response.json({ url: "https://checkout.stripe.com/test" });
    }
    throw Error(String(url));
  };
  t.after(() => {
    global.fetch = real;
    db.close();
  });
  const call = (path: string, body?: any, headers = {}) =>
    worker.fetch(
      body === undefined ? apiGet(path, { headers }) : apiRequest(path, body, { headers }),
      env,
      {} as any,
    );
  return { env, kv, call, mail, senders, requests };
}
function cookie(r: Response) {
  return r.headers.get("set-cookie")!.split(";")[0];
}
test("password invitation, simultaneous redemption, login, reset and session revocation", async (t) => {
  const { env, call, kv, mail, senders } = fixture(t);
  await createClient(kv, { email });
  const request = "/api/portal/password/request",
    complete = "/api/portal/password/complete";
  await call(request, { email: "unknown@example.ca" });
  assert.equal(mail.length, 0);
  await call(request, { email });
  assert.equal(senders[0], "Webao <account@webao.ca>");
  const token = mail[0].split("#setup=")[1].slice(0, 64),
    code = mail[0].match(/\b\d{8}\b/)![0];
  const pair = await Promise.all([
    call(complete, { token, password }),
    call(complete, { code, email, password }),
  ]);
  assert.equal(pair.filter((r) => r.ok).length, 1);
  const headers = { cookie: cookie(pair.find((r) => r.ok)!) };
  assert.equal((await call("/api/portal/me", undefined, headers)).status, 200);
  assert.equal((await call(complete, { email, code, password })).status, 401);
  assert.equal((await call("/api/portal/login", { email, password: "oops" })).status, 401);
  const login = await call("/api/portal/login", { email: email.toUpperCase(), password });
  assert.ok(login.ok);
  assert.match(login.headers.get("set-cookie")!, /HttpOnly; Secure/);
  await rows(env, "DELETE FROM limits");
  await call(request, { email });
  const reset = mail.at(-1)!.match(/\b\d{8}\b/)![0];
  assert.ok((await call(complete, { email, password: password + "2", code: reset })).ok);
  assert.equal((await call("/api/portal/me", undefined, headers)).status, 401);
  assert.equal((await call("/api/portal/me", undefined, { cookie: cookie(login) })).status, 401);
});
test("manual grants, private offers, eligibility, Stripe price, session isolation and audit", async (t) => {
  const { env, kv, call, requests } = fixture(t);
  const c = await createClient(kv, { email, items: ["grow-month"] }),
    other = await createClient(kv, { email: "other@example.ca" });
  await kv.put("config:auth", JSON.stringify({ passwordHash: "1".repeat(64) }));
  const path = "/api/admin/account?client=" + c.id;
  const admin = { authorization: "Bearer " + (await issueToken(kv, "203.0.113.9")) };
  const user = { cookie: cookie(await startSession(env, c)) };
  assert.equal((await call(path, undefined, user)).status, 401);
  const grant = { action: "grant", title: "Calendar", product: "booking", item: randomUUID() };
  const a = await bodyOf(await call(path, grant, admin));
  assert.ok(a.services.some((s: any) => s.manual));
  assert.ok(!a.offers.some((s: any) => s.product === "booking"));
  assert.equal((await call(path, grant, admin)).status, 409);
  const offer = {
    action: "offer",
    title: "Local photography",
    term: "onetime",
    cents: 23400,
    item: randomUUID(),
    draft: true,
  };
  const b = await bodyOf(await call(path, offer, admin));
  assert.equal(b.entries.length, 2);
  const item = "of_" + offer.item;
  assert.ok(!b.offers.some((o: any) => o.id === item));
  assert.ok((await call(path, { action: "publish", item }, admin)).ok);
  const buy = { action: "buy", id: item, cents: 1 };
  const url = "/api/portal/offer";
  assert.equal((await call(url, buy, { cookie: cookie(await startSession(env, other)) })).status, 409);
  assert.equal((await call(url, buy, { cookie: cookie(await startAdminViewSession(env, c)) })).status, 403);
  assert.ok((await call(url, buy, user)).ok);
  assert.equal(requests[0].get("line_items[0][price_data][unit_amount]"), "23400");
  assert.equal(requests[0].get("metadata[client]"), c.id);
  await recordOrder(
    env,
    c,
    { id: "cs_offer", metadata: { offer: item }, amount_total: 23400, currency: "cad" },
    [{ title: offer.title, key: item + "-onetime", term: "onetime" }],
    Date.now(),
  );
  const view = await bodyOf(await call(path, undefined, admin));
  assert.equal(view.entries.find((e: any) => e.id === item).state, "purchased");
  assert.equal(view.activity.length, 3);
  assert.equal((await call(url, buy, user)).status, 409);
  assert.equal((await bodyOf(await call("/api/admin/account", undefined, admin))).converted, 1);
});
test("signed delayed checkout, duplicate events, receipts, independent subscriptions and mail retry", async (t) => {
  const { env, kv, call, mail, senders } = fixture(t);
  const send = async (type: string, id: string, status: string, session = "cs_1", sub = "sub_1") => {
    const created = Math.floor(Date.now() / 1000);
    const event = {
      id,
      created,
      type,
      data: {
        object: {
          id: session,
          customer_email: email,
          customer: "cus_a",
          payment_status: status,
          subscription: sub,
          amount_total: 14999,
          currency: "cad",
          metadata: { items: "grow-month" },
        },
      },
    };
    const signature = createHmac("sha256", "testing")
      .update(created + "." + JSON.stringify(event))
      .digest("hex");
    const r = await call("/api/stripe/webhook", event, {
      "stripe-signature": "t=" + created + ",v1=" + signature,
    });
    assert.ok(r.ok, await r.text());
  };
  await send("checkout.session.completed", "evt1", "unpaid");
  assert.equal(await findClientByEmail(kv, email), null);
  await send("checkout.session.async_payment_succeeded", "evt2", "paid");
  await send("checkout.session.completed", "evt3", "paid");
  assert.equal(mail.length, 1);
  assert.match(mail[0], /#setup=/);
  assert.equal(senders[0], "Webao <start@webao.ca>");
  env.SMTP2GO_API_KEY = "";
  await send("checkout.session.completed", "evt4", "paid", "cs_2", "sub_2");
  const c = (await findClientByEmail(kv, email))!;
  assert.equal((await dashboard(env, c)).history.length, 2);
  await billingEvent(env, "customer.subscription.deleted", { id: "sub_1", status: "canceled" }, Date.now());
  assert.equal((await dashboard(env, c)).services.length, 1);
  await billingEvent(
    env,
    "invoice.paid",
    {
      id: "in_2",
      subscription: "sub_2",
      created: 1234,
      amount_paid: 14999,
      currency: "cad",
      payment_intent: "pi_2",
    },
    Date.now(),
  );
  await billingEvent(env, "charge.refunded", { payment_intent: "pi_2", amount_refunded: 550 }, Date.now());
  assert.equal((await dashboard(env, c)).history.at(-1)?.refunded, 550);
  env.SMTP2GO_API_KEY = "testing";
  await rows(env, "UPDATE orders SET retry=0");
  await maintenance(env);
  assert.equal(senders[1], "Webao <billing@webao.ca>");
  assert.equal((await first(env, "SELECT mail FROM orders WHERE id='cs_2'")).mail, "sent");
});

test("founding payment link slug in metadata.client does not block first purchase", async (t) => {
  const { env, kv, call } = fixture(t);
  const created = Math.floor(Date.now() / 1000);
  const event = {
    id: "evt_slug",
    created,
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_slug",
        customer_email: email,
        customer: "cus_slug",
        payment_status: "paid",
        subscription: "sub_slug",
        amount_total: 5999,
        currency: "cad",
        metadata: { items: "grow-month", client: "lart-du-naturel", plan: "founding" },
      },
    },
  };
  const signature = createHmac("sha256", "testing")
    .update(created + "." + JSON.stringify(event))
    .digest("hex");
  const r = await call("/api/stripe/webhook", event, {
    "stripe-signature": "t=" + created + ",v1=" + signature,
  });
  assert.ok(r.ok, await r.text());
  const c = (await findClientByEmail(kv, email))!;
  assert.ok(c);
  assert.equal((await dashboard(env, c)).history.length, 1);
});
test("manual client creation, exact lookup, ads access, revocation and paused recommendations", async (t) => {
  const { env, kv, call } = fixture(t);
  const admin = { authorization: "Bearer " + (await issueToken(kv, "203.0.113.9")) };
  const endpoint = "/api/admin/account";
  assert.equal((await call(endpoint, undefined, admin)).status, 503);
  await kv.put("config:auth", JSON.stringify({ passwordHash: "a".repeat(64) }));
  const created = await bodyOf(
    await call(endpoint, { action: "create", email, business: "Shop", lang: "fr" }, admin),
  );
  assert.ok(created.id);
  const api = endpoint + "?client=" + created.id;
  const result = await bodyOf(await call("/api/admin/clients?email=" + email, undefined, admin));
  assert.equal(result.items[0].id, created.id);
  const c = (await findClientByEmail(kv, email))!;
  const auth = { cookie: cookie(await startSession(env, c)) };
  const grant = { item: randomUUID(), action: "grant", title: "Ads", product: "ads-google" };
  assert.ok((await call(api, grant, admin)).ok);
  const me = async () => (await bodyOf(await call("/api/portal/me", undefined, auth))).client;
  assert.ok((await me()).ads);
  assert.equal((await me()).hasWebsite, false);
  assert.equal((await call("/api/portal/onboarding", {}, auth)).status, 409);
  assert.ok(
    (await call(api, { action: "revoke", item: "gr_" + grant.item, reason: "Service ended" }, admin)).ok,
  );
  assert.equal((await me()).ads, undefined);
  assert.equal((await call("/api/portal/ads-onboarding", {}, auth)).status, 409);
  await call(api, { action: "hide-auto" }, admin);
  assert.equal((await me()).offers.length, 0);
  assert.ok((await call(api, { action: "restore" }, admin)).ok);
  assert.ok((await me()).offers.length);
});
test("existing Grow subscription prevents a duplicate purchase in signed-in checkout", async (t) => {
  const { env, kv, call, requests } = fixture(t);
  const c = await createClient(kv, { email, items: ["grow-month"] });
  const auth = { cookie: cookie(await startSession(env, c)) };
  const checkout = () => call("/api/checkout/session", { email, items: [{ key: "grow-year" }] }, auth);
  assert.equal((await checkout()).status, 409);
  assert.equal(requests.length, 0);
  const view = await dashboard(env, c);
  assert.deepEqual(view.services[0].includes, ["Quote Photo Upload"]);
  assert.ok(!view.offers.some((o) => o.product === "quotephoto"));
});

test("checkout verification requires a fresh operator ticket and only creates the fixed zero-price item", async (t) => {
  const { env, call, requests } = fixture(t);
  const { sha256Hex } = await import("../worker/util");
  const path = "/api/checkout/check",
    ticket = "1".repeat(64);
  assert.equal((await call(path, { ticket })).status, 404);
  await rows(
    env,
    "INSERT INTO checkout_checks(ticket,email,expires) VALUES(?,?,?)",
    await sha256Hex(ticket),
    email,
    Date.now() + 60000,
  );
  const stub = global.fetch;
  global.fetch = async (url, init) => {
    await stub(url, init);
    return Response.json({ id: "cs_zero", amount_total: 0, url: "https://checkout.stripe.com/fixture" });
  };
  const r = await call(path, { ticket, email: "other@example.ca", items: [{ key: "grow-month" }] });
  assert.equal(r.status, 200);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].get("customer_email"), email);
  assert.equal(requests[0].get("line_items[0][price_data][unit_amount]"), "0");
  assert.equal(requests[0].get("metadata[items]"), "verification-onetime");
  await rows(env, "UPDATE checkout_checks SET completed=? WHERE session='cs_zero'", Date.now());
  assert.equal((await call(path, { ticket })).status, 404);
});
