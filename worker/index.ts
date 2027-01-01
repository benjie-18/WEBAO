import { checkoutCheck } from "./checkout-check";
// Retain the registered class and its original namespace without exposing
// its data. The portal now uses the independent PORTAL_DB D1 binding.
export class PortalLedger {
  async fetch() { return new Response(null,{status:410}); }
}
import {checkWebhook} from "./provider-status";
import {offerAction} from "./offers";
import {maintenance,dashboard,product} from "./commerce";
import {password} from "./password";
// WEBAO worker entry: JSON API under /api/*, static-asset fallthrough otherwise.
// The site itself is a static Astro build (dist/client); this handler preserves
// its behavior exactly and only intercepts /api/* requests.

import { handlePageview, handleClick, handleHeartbeat } from "./track";
import { handleFormSubmit } from "./forms";
import { handleAudit, handleAuditFull, handleAuditGet, handleAuditReport } from "./audit";
import { handlePreviewImage, handlePreviewMore, handlePreviewSite } from "./site-import";
import { handleGo, handleLeadRegister, handleLeadReply } from "./leads";
import { handleAdmin } from "./admin";
import { handleCheckoutSession } from "./checkout";
import { handleStripeWebhook } from "./stripe-webhook";
import {
  clientForSession,sessionViaAdmin,
  handleOnboardingNudges,
  handlePortalClaim,
  handlePortalExchange,
  handlePortalAdsLeadOutcome,
  handlePortalAdsOnboarding,
  handlePortalLogout,
  handlePortalReview,
  handlePortalMe,
  handlePortalOnboarding,
  handlePortalRequestLink,
} from "./portal";
import { handleDomainChecks, isMainHost, resolveTenant, tenantPageResponse } from "./tenants";
import { handleInternalBuild, servePreviewSite, servePublishedSite } from "./builds";
import { handleMonthlyReports, recordTenantView } from "./reports";
import { handleSessionBundlesRebuild } from "./sessions";
import { handleAdsLeadIntake } from "./ads";
import { handleAbandonedFollowups } from "./recovery";
import { isTestMode, json } from "./util";
import { KvWriteError } from "./kv";

/**
 * The site's own 404 page, in the visitor's language. env.ASSETS answers a
 * missing path with an empty 404 body, which showed as a blank page.
 */
async function notFoundPage(request: Request, env: Env, url: URL): Promise<Response> {
  const fr = url.pathname === "/fr" || url.pathname.startsWith("/fr/");
  try {
    const page = await env.ASSETS.fetch(new Request(new URL(fr ? "/fr/404/" : "/404", url)));
    if (page.ok) {
      const headers = new Headers(page.headers);
      headers.delete("etag");
      headers.set("cache-control", "no-store");
      return new Response(request.method === "HEAD" ? null : page.body, { status: 404, headers });
    }
  } catch (e) {
    console.error("404 page error", (e as Error)?.message);
  }
  return new Response("Not found", { status: 404 });
}

async function routeApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const p = url.pathname;

  if (p === "/api/track/pageview" && req.method === "POST") return handlePageview(req, env);
  if (p === "/api/track/click" && req.method === "POST") return handleClick(req, env);
  if (p === "/api/track/heartbeat" && req.method === "POST") return handleHeartbeat(req, env);
  if (p === "/api/forms/submit" && req.method === "POST") return handleFormSubmit(req, env);
  if (p === "/api/leads/register" && req.method === "POST") return handleLeadRegister(req, env);
  if (p === "/api/leads/reply" && req.method === "POST") return handleLeadReply(req, env);
  if (p === "/api/audit" && req.method === "POST") return handleAudit(req, env);
  if (p === "/api/audit/report" && req.method === "POST") return handleAuditReport(req, env);
  if (p.startsWith("/api/audit/") && p.endsWith("/full") && req.method === "POST") return handleAuditFull(req, env, p);
  if (p.startsWith("/api/audit/") && req.method === "GET") return handleAuditGet(req, env, p);
  if (p === "/api/preview/site" && req.method === "POST") return handlePreviewSite(req, env);
  if (p === "/api/preview/more" && req.method === "POST") return handlePreviewMore(req, env);
  if (p === "/api/preview/image" && req.method === "GET") return handlePreviewImage(req, env, url);
  if (p === "/api/checkout/check" && req.method === "POST") return checkoutCheck(req,env);
  if (p === "/api/checkout/session" && req.method === "POST"){
    if(await sessionViaAdmin(req,env))return json({ok:false,error:"Exit client view before checkout"},403)
    const client=env.PORTAL_DB?await clientForSession(req,env):null
    if(!client)return handleCheckoutSession(req,env)
    const owned=(await dashboard(env,client)).services.map(s=>product(s.key))
    return handleCheckoutSession(req,env,{id:client.id,email:client.email,customer:client.stripeCustomerId,owned:[...new Set(owned)]})
  }
  if (p === "/api/stripe/webhook" && req.method === "POST") return handleStripeWebhook(req, env);
  if(req.method==="POST" && /^\/api\/portal\/(login|password\/(request|complete))$/.test(p))return password(req,env,p.slice(12))
  if (p === "/api/portal/request-link" && req.method === "POST") return handlePortalRequestLink(req, env);
  if (p === "/api/portal/exchange" && req.method === "POST") return handlePortalExchange(req, env);
  if (p === "/api/portal/claim" && req.method === "POST") return handlePortalClaim(req, env);
  if (p==="/api/portal/offer" && req.method==="POST")return offerAction(req,env)
  if (p === "/api/portal/me" && req.method === "GET") return handlePortalMe(req, env);
  if (p === "/api/portal/onboarding" && req.method === "POST") return handlePortalOnboarding(req, env);
  if (p === "/api/portal/review" && req.method === "POST") return handlePortalReview(req, env);
  if (p === "/api/portal/ads-onboarding" && req.method === "POST") return handlePortalAdsOnboarding(req, env);
  if (p === "/api/portal/ads-lead-outcome" && req.method === "POST") return handlePortalAdsLeadOutcome(req, env);
  if (p === "/api/portal/logout" && req.method === "POST") return handlePortalLogout(req, env);
  if (p === "/api/internal/onboarding-nudges" && req.method === "POST") return handleOnboardingNudges(req, env);
  if (p === "/api/internal/domain-checks" && req.method === "POST") return handleDomainChecks(req, env);
  if (p === "/api/internal/build" && req.method === "POST") return handleInternalBuild(req, env);
  if (p === "/api/internal/monthly-reports" && req.method === "POST") return handleMonthlyReports(req, env);
  if (p === "/api/internal/session-bundles/rebuild" && req.method === "POST")
    return handleSessionBundlesRebuild(req, env);
  if (p === "/api/internal/abandoned-followups" && req.method === "POST") return handleAbandonedFollowups(req, env);
  if (p === "/api/internal/ads-lead" && req.method === "POST") return handleAdsLeadIntake(req, env);
  if (p.startsWith("/api/admin/")) return handleAdmin(req, env, url);

  return json({ ok: false, error: "Not found" }, 404);
}

async function handleFetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Tenant hosts: a non-main hostname with a domain mapping resolves to
    // its client and serves only that client's space. Unmapped hosts fall
    // through to the main site for now; once Cloudflare for SaaS custom
    // hostnames are enabled, unverified hosts are rejected at the edge
    // before they ever reach this worker.
    if (!isMainHost(url.hostname)) {
      try {
        const tenant = await resolveTenant(env.WEBAO_KV, url.hostname);
        if (tenant) {
          if (request.method !== "GET" && request.method !== "HEAD") {
            return tenantPageResponse(tenant, request, url.hostname);
          }
          const site = await servePublishedSite(env, tenant, url);
          if (site) {
            if (request.method === "GET" && ctx && typeof ctx.waitUntil === "function") {
              ctx.waitUntil(recordTenantView(env.WEBAO_KV, tenant.id));
            }
            if (request.method === "HEAD") {
              return new Response(null, { status: site.status, headers: site.headers });
            }
            return site;
          }
          return tenantPageResponse(tenant, request, url.hostname);
        }
      } catch (e) {
        console.error("tenant error", (e as Error)?.message);
        return new Response("Internal error", { status: 500 });
      }
    }

    // Client build previews: the draft (or published) site under
    // /preview/<clientId>/, linked from the portal review card.
    const previewMatch = /^\/preview\/(cl_[a-f0-9]{24})(?:\/(.*))?$/.exec(url.pathname);
    if (previewMatch && (request.method === "GET" || request.method === "HEAD")) {
      try {
        const res = await servePreviewSite(env, previewMatch[1], previewMatch[2] || "index.html");
        if (request.method === "HEAD") {
          return new Response(null, { status: res.status, headers: res.headers });
        }
        return res;
      } catch (e) {
        console.error("preview error", (e as Error)?.message);
        return new Response("Internal error", { status: 500 });
      }
    }

    // Redirect old subdomain to the canonical domain.
    if (url.hostname === "webao.bnji.net") {
      url.hostname = "webao.ca";
      url.protocol = "https:";
      return Response.redirect(url.toString(), 301);
    }

    // Tracked outreach links: log the click, redirect to the real page.
    // handleGo never throws for logging problems, a sent link must not break.
    if (url.pathname.startsWith("/go/")) {
      return handleGo(request, env, url);
    }

    // Personalized checkout link for Karaté Saint-Jean ($60/mo custom offer).
    if (
      url.pathname === "/karate-saint-jean" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://buy.stripe.com/00wbJ1f6D26B0Jy9pVg3602",
          "cache-control": "private, no-store",
        },
      });
    }

    // Personalized checkout link for LaSalle Kempo Karate ($60/mo custom offer).
    if (
      url.pathname === "/lasalle-kempo" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://buy.stripe.com/9B67sL4rZcLfboceKfg3603",
          "cache-control": "private, no-store",
        },
      });
    }

    // Personalized checkout link for Impera Cleaning ($60/mo custom offer).
    if (
      url.pathname === "/impera-cleaning" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://buy.stripe.com/8x27sLcYv7qV0Jy7hNg3604",
          "cache-control": "private, no-store",
        },
      });
    }

    // Personalized checkout link for MaxiPro Clean ($60/mo custom offer).
    if (
      url.pathname === "/maxipro-clean" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://buy.stripe.com/eVqeVd0bJdPjak8cC7g3605",
          "cache-control": "private, no-store",
        },
      });
    }

    // Personalized checkout link for Langage Stimulation ($60/mo custom offer).
    if (
      url.pathname === "/langage-stimulation" &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return new Response(null, {
        status: 302,
        headers: {
          location: "https://buy.stripe.com/bJecN5bUr5iNfEscC7g3606",
          "cache-control": "private, no-store",
        },
      });
    }

    // Audit results: /audits/<id> (and /fr/audits/<id>) is not a
    // prerendered page (the site is a static build), so serve the static
    // results shell at /audits/ (or the French shell at /fr/audits/)
    // for any /audits/<id> URL. The shell loads the audit from
    // GET /api/audit/<id> and renders it client-side.
    const auditMatch = /^\/(?:fr\/)?audits\/([A-Za-z0-9:_.-]+)$/.exec(url.pathname);
    if (auditMatch && (request.method === "GET" || request.method === "HEAD")) {
      const shellUrl = new URL(url.pathname.startsWith("/fr/") ? "/fr/audits/" : "/audits/", url);
      const shell = await env.ASSETS.fetch(new Request(shellUrl.toString(), request));
      if (request.method === "HEAD") {
        return new Response(null, { status: shell.status, headers: shell.headers });
      }
      return shell;
    }

    if (url.pathname.startsWith("/api/")) {
      try {
        const response = await routeApi(request, env);
        if (response.ok && url.pathname.startsWith("/api/checkout/") && ctx?.waitUntil)
          ctx.waitUntil(checkWebhook(env));
        return response;
      } catch (e) {
        if (e instanceof KvWriteError) {
          // Storage writes are unavailable (e.g. the daily KV write quota is
          // exhausted). Say so honestly instead of a cryptic 500; the quota
          // resets daily and nothing the user did caused this.
          console.error("api KV write unavailable", (e as Error)?.cause);
          return json(
            { ok: false, error: "Storage is temporarily unavailable. Please try again shortly." },
            503,
          );
        }
        // Never leak internals; log via observability.
        console.error("api error", (e as Error)?.message);
        return json({ ok: false, error: "Internal error" }, 500);
      }
    }

    // Demo/carousel imagery: served from static assets when present,
    // otherwise from KV (images are stored as base64 in the repo and
    // restored at build time, but KV is the durable fallback).
    // NOTE: env.ASSETS.fetch() throws (rather than returning 404) for paths
    // absent from the asset manifest, so it must stay inside try/catch.
    if (url.pathname.startsWith("/demos/") || url.pathname.startsWith("/carousel/")) {
      try {
        const asset = await env.ASSETS.fetch(request);
        if (asset.status !== 404) return asset;
      } catch (e) {
        console.error("asset fetch error", (e as Error)?.message);
      }
      try {
        const data = await env.WEBAO_KV.get("img:" + url.pathname, "arrayBuffer");
        if (data) {
          const ct = url.pathname.endsWith(".png") ? "image/png"
            : url.pathname.endsWith(".webp") ? "image/webp"
            : "image/jpeg";
          return new Response(data, {
            headers: {
              "content-type": ct,
              "cache-control": "public, max-age=31536000, immutable",
            },
          });
        }
      } catch (e) {
        console.error("kv image error", (e as Error)?.message);
      }
      // A missing image stays a bare 404; a missing page gets the 404 page.
      return /\.[a-z0-9]+$/i.test(url.pathname)
        ? new Response("Not found", { status: 404 })
        : notFoundPage(request, env, url);
    }

    // Everything else: the static site, served by the assets binding.
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404 || (request.method !== "GET" && request.method !== "HEAD")) return asset;
    return notFoundPage(request, env, url);
}

export default {
  async scheduled(_event:unknown,env:Env){await Promise.all([maintenance(env),checkWebhook(env)])},
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const res = await handleFetch(request, env, ctx);
    if (!isTestMode(env)) return res;
    // Test site: identical content, but never indexed.
    const headers = new Headers(res.headers);
    headers.set("X-Robots-Tag", "noindex, nofollow");
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  },
};
