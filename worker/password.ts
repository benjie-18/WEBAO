import { first, limit, rows, transact } from "./ledger";
import { findClientByEmail, getClient, type Client } from "./clients";
import { sendClientEmail, senders } from "./mailer";
import {
  clientIp,
  EMAIL_RE,
  err,
  json,
  originAllowed,
  randomHex,
  readJson,
  sha256Hex,
  timingSafeEqual,
} from "./util";
import { sessionViaAdmin, startSession } from "./portal";

// Workerd caps a single WebCrypto PBKDF2 call at 100k iterations.
// Feed each full result into the next pass with a distinct domain.
async function derive(password: string, salt: string) {
  const enc = new TextEncoder();
  let bytes = enc.encode(password);
  for (let i = 0; i < 6; i++) {
    const key = await crypto.subtle.importKey("raw", bytes, "PBKDF2", false, ["deriveBits"]);
    bytes = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          iterations: 100000,
          salt: enc.encode("webao-v1/" + i + "/" + salt),
        },
        key,
        256,
      ),
    );
  }
  return btoa(String.fromCharCode(...bytes));
}
async function proof(env: Env, id: string, code: string) {
  // Keep the short code uncheckable from a database export alone.
  if (!env.SMTP2GO_API_KEY) throw Error("Mail unavailable");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(env.SMTP2GO_API_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode("portal-code/" + id + "/" + code))),
    ),
  );
}
export async function invite(env: Env, c: Client, order?: { summary: string; purpose: "start" | "billing" }) {
  const summary = order?.summary ?? "";
  const purpose = order?.purpose ?? "account";
  const address = senders[purpose];
  if (!env.SMTP2GO_API_KEY || env.TEST_MODE === "1") return false;
  const fr = c.lang === "fr",
    url = "https://webao.ca" + (fr ? "/fr/portail/" : "/portal/");
  const configured = !!(await first(env, "SELECT 1 FROM credentials WHERE client=?", c.id));
  const subject = summary
    ? fr
      ? "Commande confirmée"
      : "Order confirmed"
    : fr
      ? "Votre mot de passe"
      : "Your password";
  let href = url;
  let caption = fr ? "Voir mes services" : "View my services";
  let instructions = "";
  if (!summary || !configured) {
    const token = randomHex(32),
      code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 100000000).padStart(8, "0");
    const hash = await sha256Hex(token);
    await rows(
      env,
      "INSERT OR REPLACE INTO challenges VALUES(?,?,?,?,0)",
      c.id,
      hash,
      await proof(env, c.id, code),
      Date.now() + 900000,
    );
    href += "#setup=" + token;
    caption = fr ? "Choisir mon mot de passe" : "Set my password";
    instructions =
      (fr ? "Ou entrez ce code unique dans le portail" : "Or enter this one-time code in the portal") +
      " · " +
      code +
      "\n" +
      (fr
        ? "Valide 15 minutes. Ne partagez jamais ce code."
        : "Valid for 15 minutes. Never share this code.");
  }
  const escape = (input: string) =>
    input.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>");
  const text = [summary, caption + " → " + href, instructions, address]
    .filter(Boolean)
    .join("\n\n");
  const html =
    '<div style="max-width:520px;margin:auto;font:16px/1.6 Arial,sans-serif;color:#141822;padding:28px"><b>WEBAO</b><h2>' +
    subject +
    "</h2>" +
    escape(summary) +
    '<p><a style="display:inline-block;background:#141822;color:#fff;text-decoration:none;border-radius:24px;padding:14px 22px" href="' +
    href +
    '">' +
    caption +
    " →</a></p>" +
    escape(instructions) +
    `<p><a href="mailto:${address}">${address}</a></p></div>`;
  return sendClientEmail(env, { purpose, to: c.email, subject: "WEBAO · " + subject, text, html });
}
export async function password(req: Request, env: Env, path: string) {
  if (!env.PORTAL_DB) return err("Account service unavailable", 503);
  if (!originAllowed(req, true, env) || (await sessionViaAdmin(req, env))) return err("Forbidden", 403);
  if (!(await limit(env, "access:" + clientIp(req), 25, 600))) return err("Try later", 429);
  const body = (await readJson(req).catch(() => null)) as Record<string, unknown> | null;
  if (!body) return err("Invalid request");
  const email = String(body.email || "")
      .trim()
      .toLowerCase(),
    secret = typeof body.password === "string" ? body.password : "";
  const token = String(body.token || ""),
    code = String(body.code || "");
  let c: Client | null = null;
  if (path === "password/complete" && /^[a-f0-9]{64}$/.test(token)) {
    const record = await first(
      env,
      "SELECT client FROM challenges WHERE token=? AND expires>?",
      await sha256Hex(token),
      Date.now(),
    );
    if (record) c = await getClient(env.WEBAO_KV, record.client);
  } else if (EMAIL_RE.test(email) && email.length <= 200) {
    c = await findClientByEmail(env.WEBAO_KV, email);
    if (c?.email !== email) c = null;
  }
  if (path === "password/request") {
    if ((await limit(env, "invite:" + (await sha256Hex(email)), 1, 60)) && c) await invite(env, c);
    return json({ ok: true });
  }
  if (secret.length > 256) return err("Invalid password");
  if (path === "login") {
    if (!(await limit(env, "login:" + (await sha256Hex(email)), 10, 600))) return err("Try later", 429);
    const cred = await first(env, "SELECT * FROM credentials WHERE client=?", c?.id || "");
    const check = await derive(secret, cred?.salt || randomHex(16));
    if (!cred || !c || !timingSafeEqual(cred.digest, check)) return err("Invalid email or password", 401);
    return startSession(env, c, { credential: cred.digest });
  }
  if (!c || secret.length < 12 || (!token && !/^\d{8}$/.test(code))) return err("Check code and password");
  const challenge = await first(
    env,
    "UPDATE challenges SET attempts=attempts+1 WHERE client=? AND expires>? AND attempts<5 RETURNING *",
    c.id,
    Date.now(),
  );
  if (
    !challenge ||
    !(token
      ? timingSafeEqual(await sha256Hex(token), challenge.token)
      : timingSafeEqual(await proof(env, c.id, code), challenge.code))
  )
    return err("Invalid or expired code", 401);
  const salt = randomHex(16),
    digest = await derive(secret, salt),
    now = Date.now();
  const [saved] = await transact(
    env,
    [
      "INSERT OR REPLACE INTO credentials SELECT client,?,?,? FROM challenges WHERE client=? AND token=? AND expires>? RETURNING client",
      salt,
      digest,
      now,
      c.id,
      challenge.token,
      now,
    ],
    ["DELETE FROM sessions WHERE client=? AND changes()>0", c.id],
    ["DELETE FROM challenges WHERE token=?", challenge.token],
  );
  if (!saved.length) return err("Expired code", 401);
  await sendClientEmail(env, {
    purpose: "account",
    to: c.email,
    subject: "WEBAO · " + (c.lang === "fr" ? "Mot de passe modifié" : "Password changed"),
    text:
      c.lang === "fr"
        ? "Votre mot de passe a été modifié. Besoin d’aide? account@webao.ca"
        : "Your password was changed. Need help? account@webao.ca",
  });
  return startSession(env, c, { credential: digest });
}
