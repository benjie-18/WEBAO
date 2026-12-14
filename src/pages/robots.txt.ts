import { HIDDEN_DEMOS } from "../lib/demos";
import { demoPath } from "../lib/demo-path";
import { locales } from "../lib/i18n/config";

export function GET() {
  const exclusions = Array.from(HIDDEN_DEMOS).flatMap(id =>
    locales.map(locale => `Disallow: ${demoPath(id, locale)}`),
  );
  return new Response(`User-agent: *
Allow: /

# Utility and transactional pages: noindex on the page itself; keep crawlers
# out to save crawl budget.
Disallow: /api/
Disallow: /admin
Disallow: /fr/admin
Disallow: /checkout
Disallow: /fr/checkout
Disallow: /404
Disallow: /fr/404

${exclusions.join("\n")}

Sitemap: https://webao.ca/sitemap.xml
`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
