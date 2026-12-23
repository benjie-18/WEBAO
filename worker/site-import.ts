// Site import for the free preview (/free-preview, /fr/apercu-gratuit).
//
// The visitor gives their own website address; this fetches the public page
// once so the browser can lift the logo, photos, services and phone number
// into the preview (src/lib/site-import.ts does the reading, client-side).
//
//   POST /api/preview/site   { url }            → home page HTML + a ticket
//   POST /api/preview/more   { ticket, urls }   → up to 5 more pages or stylesheets
//   GET  /api/preview/image?t=<ticket>&u=<url>  → one image, passed through
//
// Nothing is stored: the ticket is a signed list of the hosts the home page
// itself uses, so the last two routes only reach that one site and its image
// hosts, for a day. No KV write is spent on any of it.
//
// Facebook and Instagram are refused on purpose. Both send logged-out
// requests to a login page and forbid automated collection, so the page asks
// the visitor for their logo and photos instead.

import { clientIp, err, isTestMode, json, originAllowed, readJson } from "./util";

const USER_AGENT = "Mozilla/5.0 (compatible; WEBAO-Preview/1.0; +https://webao.ca/free-preview)";
const TIMEOUT_MS = 9000;
const MAX_REDIRECTS = 5;
const MAX_TEXT = 1_500_000;
const MAX_IMAGE = 8_000_000;
const MAX_MORE = 5;
const MAX_HOSTS = 24;
const TICKET_MS = 24 * 3600 * 1000;
const IMAGE_TYPES = /^image\/(jpeg|png|webp|avif|gif|svg\+xml)$/;
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|tiktok\.com|linkedin\.com)$/;
const OWN = /(^|\.)(webao\.ca|webao\.bnji\.net)$/;

class ImportError extends Error {}

/** A public web address on a real domain name, or null. IP addresses,
 *  local names, odd ports and embedded credentials are all refused. */
export function publicUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value.replace(/^\/\//, "")}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  // A final label of letters rules out every IPv4 and IPv6 spelling.
  if (!/^([a-z0-9_]([a-z0-9_-]*[a-z0-9_])?\.)+(xn--[a-z0-9-]+|[a-z]{2,})$/.test(host)) return null;
  if (/\.(local|localhost|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/.test(host)) return null;
  u.hash = "";
  return u;
}

/** fetch() that checks every redirect hop, not just the first address. */
async function fetchPublic(start: URL, accept: string, allowed?: (host: string) => boolean, ms = TIMEOUT_MS): Promise<{ res: Response; url: URL }> {
  let url = start;
  const signal = AbortSignal.timeout(ms);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (OWN.test(url.hostname) || SOCIAL.test(url.hostname) || (allowed && !allowed(url.hostname))) throw new ImportError("blocked");
    const res = await fetch(url.toString(), {
      redirect: "manual",
      signal,
      headers: { "User-Agent": USER_AGENT, Accept: accept, "Accept-Language": "fr-CA,fr;q=0.9,en-CA;q=0.8,en;q=0.7" },
    });
    if (res.status < 300 || res.status > 399 || res.status === 304) return { res, url };
    const next = res.headers.get("location");
    await res.body?.cancel();
    const target = next ? publicUrl(new URL(next, url).toString()) : null;
    if (!target) throw new ImportError("redirect");
    url = target;
  }
  throw new ImportError("redirects");
}

/** Read at most `max` bytes. Over that, text is cut and images are refused. */
async function readBytes(res: Response, max: number, cut: boolean): Promise<Uint8Array> {
  if (!cut && Number(res.headers.get("content-length") || 0) > max) throw new ImportError("large");
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      if (!cut) throw new ImportError("large");
      break;
    }
  }
  const out = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const p of parts) {
    const piece = p.subarray(0, out.length - at);
    out.set(piece, at);
    at += piece.length;
  }
  return out;
}

/** Older local sites are often Latin-1; read them as they declare themselves. */
export function decodeText(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const label = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] || "utf-8";
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

// ── Ticket: a signed, day-long list of hosts ───────────────────────────────

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function ticketKey(env: Env): Promise<CryptoKey | null> {
  // Reuses an existing secret, under its own label, so there is nothing new
  // to set up. The test site has no secrets and reaches nothing private.
  const secret = env.INTERNAL_CRON_SECRET || (isTestMode(env) ? "test-site" : "");
  if (!secret) return null;
  return crypto.subtle.importKey("raw", new TextEncoder().encode(`site-import:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signTicket(key: CryptoKey, hosts: string[]): Promise<string> {
  const body = b64(new TextEncoder().encode(JSON.stringify({ h: hosts, e: Date.now() + TICKET_MS })));
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${b64(new Uint8Array(sig))}`;
}

async function readTicket(key: CryptoKey, raw: unknown): Promise<string[] | null> {
  if (typeof raw !== "string" || raw.length > 4000) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", key, unb64(sig), new TextEncoder().encode(body)))) return null;
    const t = JSON.parse(new TextDecoder().decode(unb64(body))) as { h: string[]; e: number };
    return t.e > Date.now() ? t.h : null;
  } catch {
    return null;
  }
}

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");
const inHosts = (hosts: string[]) => (host: string) => hosts.includes(bare(host));

/** The hosts a page points at, its own first. */
export function hostsIn(html: string, own: string): string[] {
  const found = new Set([bare(own)]);
  for (const m of html.matchAll(/(?:https?:)?(?:\\?\/){2}([a-z0-9.-]+\.[a-z]{2,})(?=[\\/:"'\s?)])/gi)) {
    const host = bare(m[1]);
    if (!SOCIAL.test(host) && !OWN.test(host) && publicUrl(`https://${host}`)) found.add(host);
    if (found.size >= MAX_HOSTS) break;
  }
  return [...found];
}

async function limited(req: Request, env: Env): Promise<boolean> {
  if (!env.IMPORT_LIMIT) return false;
  try {
    return !(await env.IMPORT_LIMIT.limit({ key: clientIp(req) })).success;
  } catch {
    return false;
  }
}

async function bodyOf(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed = await readJson(req, 16 * 1024);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** POST /api/preview/site */
export async function handlePreviewSite(req: Request, env: Env): Promise<Response> {
  if (!originAllowed(req, true, env)) return err("Forbidden origin", 403);
  const key = await ticketKey(env);
  if (!key) return json({ ok: false, error: "Unavailable", code: "unreachable" }, 503);
  const url = publicUrl((await bodyOf(req))?.url);
  if (!url) return json({ ok: false, error: "Enter a website address", code: "address" }, 400);
  if (SOCIAL.test(url.hostname)) return json({ ok: false, error: "Social pages cannot be read", code: "social" }, 422);
  if (await limited(req, env)) return json({ ok: false, error: "Too many tries. Wait a minute.", code: "limit" }, 429);

  // Try https first, then plain http: many of the sites worth replacing
  // never got a certificate. A bare domain also gets its www twin.
  const tries = [url];
  if (url.protocol === "https:") {
    if (!url.hostname.startsWith("www.") && url.hostname.split(".").length === 2) tries.push(new URL(url.toString().replace("://", "://www.")));
    tries.push(new URL(url.toString().replace(/^https:/, "http:")));
  }
  let social = false, hung = false;
  for (const attempt of tries) {
    // Some old sites hang on https and answer at once on http, so after a
    // timeout only the http address is worth a try.
    if (hung && attempt.protocol === "https:") continue;
    try {
      const { res, url: final } = await fetchPublic(attempt, "text/html,application/xhtml+xml", undefined, attempt === tries.at(-1) ? TIMEOUT_MS : 5000);
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !/html/i.test(type)) {
        await res.body?.cancel();
        continue;
      }
      const html = decodeText(await readBytes(res, MAX_TEXT, true), type);
      const ticket = await signTicket(key, hostsIn(html, final.hostname));
      return json({ ok: true, url: final.toString(), html, ticket });
    } catch (e) {
      if ((e as Error).message === "blocked") social = true;
      if ((e as Error).name === "TimeoutError") hung = true;
    }
  }
  // The domain only forwards to a Facebook page: common, and worth saying.
  if (social) return json({ ok: false, error: "Social pages cannot be read", code: "social" }, 422);
  return json({ ok: false, error: "Could not open that website", code: "unreachable" }, 422);
}

/** POST /api/preview/more */
export async function handlePreviewMore(req: Request, env: Env): Promise<Response> {
  if (!originAllowed(req, true, env)) return err("Forbidden origin", 403);
  const key = await ticketKey(env);
  const body = await bodyOf(req);
  const hosts = key && (await readTicket(key, body?.ticket));
  if (!hosts) return err("Expired", 403);
  if (await limited(req, env)) return err("Too many tries", 429);
  const allowed = inHosts(hosts);
  const urls = (Array.isArray(body?.urls) ? body.urls : []).slice(0, MAX_MORE).map(publicUrl);
  const pages = await Promise.all(urls.map(async (url) => {
    if (!url || !allowed(url.hostname)) return null;
    try {
      const { res, url: final } = await fetchPublic(url, "text/html,text/css", allowed);
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !/html|css/i.test(type)) {
        await res.body?.cancel();
        return null;
      }
      return { asked: url.toString(), url: final.toString(), css: /css/i.test(type), text: decodeText(await readBytes(res, MAX_TEXT / 2, true), type) };
    } catch {
      return null;
    }
  }));
  return json({ ok: true, pages: pages.filter(Boolean) });
}

/** GET /api/preview/image */
export async function handlePreviewImage(req: Request, env: Env, url: URL): Promise<Response> {
  const gone = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });
  // Our own pages only: nobody else's site gets to load images through this.
  const site = req.headers.get("Sec-Fetch-Site");
  if (site ? site !== "same-origin" : !originAllowed(req, true, env)) return gone(403);
  const key = await ticketKey(env);
  const hosts = key && (await readTicket(key, url.searchParams.get("t")));
  const target = publicUrl(url.searchParams.get("u"));
  if (!hosts || !target || !inHosts(hosts)(target.hostname)) return gone(403);
  try {
    const { res } = await fetchPublic(target, "image/avif,image/webp,image/png,image/jpeg,image/svg+xml", inHosts(hosts));
    const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!res.ok || !IMAGE_TYPES.test(type)) {
      await res.body?.cancel();
      return gone(404);
    }
    return new Response((await readBytes(res, MAX_IMAGE, false)) as unknown as BodyInit, {
      headers: {
        "content-type": type,
        "cache-control": "private, max-age=86400",
        "x-content-type-options": "nosniff",
        // An SVG opened as a page would run on our domain: switch that off.
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "x-robots-tag": "noindex",
      },
    });
  } catch {
    return gone(404);
  }
}
