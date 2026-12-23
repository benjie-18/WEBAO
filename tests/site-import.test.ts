// The free preview reads a stranger's website and puts what it finds next to
// their real name: it must copy, never invent, and must not become a way to
// reach private addresses or relay other people's files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { findColors, findLang, formatPhone, otherLanguage, pagesToRead, readSite, sentences, sharper, type Page } from '../src/lib/site-import';
import { looksLikeAddress } from '../src/lib/site-assets';
import { decodeText, handlePreviewImage, handlePreviewMore, handlePreviewSite, hostsIn, publicUrl } from '../worker/site-import';
import { apiRequest, envOf, memoryKV } from './helpers';

const page = (url: string, html: string): Page => ({ url, doc: new JSDOM(html).window.document });
const HOME = `<!doctype html><html lang="en"><head><title>Accueil | Plomberie Roy inc.</title>
<meta name="description" content="Plomberie résidentielle et commerciale à Laval, pour la maison et le commerce.">
<link rel="stylesheet" href="/wp-content/themes/roy/style.css"><link rel="stylesheet" href="/css/font-awesome.css"></head><body>
<header><a href="/"><img src="/img/roy-logo.png" alt="Plomberie Roy"></a>
<nav><ul><li><a href="/nos-services/">Nos services</a></li><li><a href="/a-propos/">À propos</a></li><li><a href="/contact/">Contact</a></li></ul></nav></header>
<h1>Votre plombier à Laval</h1>
<img src="/img/camion-300x200.jpg" srcset="/img/camion-600x400.jpg 600w, /img/camion-1400x900.jpg 1400w" width="600" height="400">
<img src="/img/visa-mastercard.png"><img src="/img/tiny.jpg" width="60" height="60">
<h2>Nos services</h2><div>
<div><h3>Débouchage de drain</h3><p>On débouche les drains de cuisine et de salle de bain.</p></div>
<div><h3>Chauffe-eau</h3><p>Installation et remplacement de votre chauffe-eau.</p></div>
<div><h3>RÉPARATION DE FUITES</h3></div>
<div><h3>Honnêteté et transparence</h3><p>Nous tenons parole avec tous nos clients.</p></div></div>
<footer>Licence RBQ : 1234-5678-90 · 123, rue des Érables, Laval (Québec) H7X 1A1 · <a href="tel:+14505550123">450.555.0123</a></footer></body></html>`;

test('a typical site: every fact is copied from the page', () => {
  const f = readSite([page('https://plomberieroy.ca/', HOME)], ['.btn{background:#c1272d}.x{background-color:#c1272d;color:#333}'], 'en');
  assert.equal(f.name, 'Plomberie Roy inc.');
  assert.equal(f.lang, 'fr', 'counted from the words, not the wrong lang attribute');
  assert.equal(f.trade, 'plumbers');
  assert.equal(f.phone, '450 555-0123');
  assert.equal(f.city, 'Laval');
  assert.equal(f.address, '123 rue des Érables, Laval H7X 1A1');
  assert.equal(f.licence, 'RBQ 1234-5678-90');
  assert.deepEqual(f.services.map((s) => s.name), ['Débouchage de drain', 'Chauffe-eau', 'Réparation de fuites']);
  assert.equal(f.services[0].text, 'On débouche les drains de cuisine et de salle de bain.');
  assert.deepEqual(f.logos, ['https://plomberieroy.ca/img/roy-logo.png']);
  assert.deepEqual(f.photos, ['https://plomberieroy.ca/img/camion-1400x900.jpg'], 'the sharp copy, without card logos and icons');
  assert.deepEqual(f.colors, ['#c1272d']);
});

test('an empty page yields nothing instead of filler', () => {
  const f = readSite([page('https://x-y.ca/', '<title>Home</title><p>Coming soon</p>')], [], 'en');
  for (const k of ['phone', 'email', 'city', 'address', 'licence', 'headline', 'intro', 'about'] as const) assert.equal(f[k], '', k);
  for (const k of ['services', 'quotes', 'hours', 'logos', 'photos', 'colors'] as const) assert.equal(f[k].length, 0, k);
  assert.equal(f.trade, 'other');
});

test('structured data: hours and signed reviews', () => {
  const ld = { '@type': 'Plumber', name: 'Roy', telephone: '514-555-0199', address: { '@type': 'PostalAddress', addressLocality: 'Brossard' },
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday'], opens: '08:00', closes: '17:30' }],
    review: { '@type': 'Review', reviewBody: 'They came the same day and left the kitchen spotless.', author: { name: 'Anne' } } };
  const f = readSite([page('https://roy.ca/', `<script type="application/ld+json">${JSON.stringify(ld)}</script><blockquote>An unsigned slogan that could be anything at all.</blockquote>`)], [], 'en');
  assert.deepEqual(f.hours, [{ days: 'Mon – Tue', time: '8 am – 5:30 pm' }]);
  assert.deepEqual(f.quotes, [{ text: 'They came the same day and left the kitchen spotless.', author: 'Anne' }]);
  assert.equal(f.city, 'Brossard');
});

test('the logo is theirs, not a partner brand on the same page', () => {
  const f = readSite([page('https://plomberiegdm.com/', '<title>Plomberie GDM</title><header><a href="/"><img src="/logo-siphonart.png"></a><a href="/"><img src="/PLOMBERIE-GDM_ROUGE.png"></a></header>')], [], 'fr');
  assert.equal(f.logos[0], 'https://plomberiegdm.com/PLOMBERIE-GDM_ROUGE.png');
});

test('helpers', () => {
  assert.equal(formatPhone('+1 (514) 555-0123 ext. 4'), '514 555-0123');
  assert.equal(formatPhone('123-4567'), '');
  assert.equal(sentences('One two. Three four five.', 12), 'One two.');
  assert.equal(looksLikeAddress('plomberie-roy.ca/fr'), true);
  assert.equal(looksLikeAddress('Plomberie Roy inc.'), false);
  assert.match(sharper('https://static.wixstatic.com/media/ab.jpg/v1/fill/w_98,h_65,blur_2/ab.jpg'), /w_1600/);
  assert.deepEqual(findColors(':root{--wp--preset--color--vivid-red:#cf2e2e;--primary:#0a5c36}a{color:#007bff}'), ['#0a5c36']);
  const home = page('https://plomberieroy.ca/', HOME);
  assert.deepEqual(pagesToRead(home), ['https://plomberieroy.ca/nos-services/', 'https://plomberieroy.ca/a-propos/', 'https://plomberieroy.ca/contact/', 'https://plomberieroy.ca/wp-content/themes/roy/style.css']);
  const two = page('https://a.ca/', '<link rel="alternate" hreflang="fr-CA" href="/fr/"><p>We fix the roof and the gutters for you and your family in the city.</p>');
  assert.equal(findLang(two, 'fr'), 'en');
  assert.equal(otherLanguage(two, 'fr'), 'https://a.ca/fr/');
});

test('only public web addresses are opened', () => {
  for (const bad of ['localhost', 'http://127.0.0.1', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://169.254.169.254/latest', 'http://10.0.0.1', 'ftp://a.ca', 'https://u:p@a.ca', 'https://a.ca:8443', 'http://printer.local', 'file:///etc/passwd', 'javascript:alert(1)', 'two words.ca', '']) assert.equal(publicUrl(bad), null, bad);
  assert.equal(publicUrl('plomberieroy.ca')?.toString(), 'https://plomberieroy.ca/');
  assert.equal(publicUrl('https://électro.ca/')?.hostname, 'xn--lectro-9ua.ca');
});

const envFor = () => { const m = memoryKV(); return { m, env: envOf(m.kv, { INTERNAL_CRON_SECRET: 'test-only' }) as any }; };
async function withFetch<T>(routes: Record<string, () => Response>, run: (seen: string[]) => Promise<T>): Promise<T> {
  const real = globalThis.fetch, seen: string[] = [];
  globalThis.fetch = (async (u: any) => { seen.push(String(u)); return (routes[String(u)] || (() => new Response('', { status: 404 })))(); }) as any;
  try { return await run(seen); } finally { globalThis.fetch = real; }
}
const html = (body: string) => () => new Response(body, { headers: { 'content-type': 'text/html' } });

test('import: home page, ticket, then only the hosts that page uses, with no storage writes', async () => {
  const { m, env } = envFor();
  await withFetch({
    'https://roy.ca/': html('<img src="https://cdn.pics.ca/a.jpg">'),
    'https://roy.ca/services': html('<h1>Services</h1>'),
    'https://cdn.pics.ca/a.jpg': () => new Response('JPG', { headers: { 'content-type': 'image/jpeg' } }),
    'https://cdn.pics.ca/page': html('<script>1</script>'),
  }, async (seen) => {
    const res = await handlePreviewSite(apiRequest('/api/preview/site', { url: 'roy.ca' }), env);
    const { ticket } = await res.json() as any;
    assert.equal(res.status, 200);
    const more = await (await handlePreviewMore(apiRequest('/api/preview/more', { ticket, urls: ['https://roy.ca/services', 'https://elsewhere.ca/'] }), env)).json() as any;
    assert.deepEqual(more.pages.map((p: any) => p.url), ['https://roy.ca/services']);
    const image = (u: string, t = ticket, headers: Record<string, string> = { 'Sec-Fetch-Site': 'same-origin' }) => {
      const url = new URL(`https://webao.ca/api/preview/image?t=${t}&u=${encodeURIComponent(u)}`);
      return handlePreviewImage(new Request(url, { headers }), env, url);
    };
    const ok = await image('https://cdn.pics.ca/a.jpg');
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('content-security-policy')!, /sandbox/);
    assert.equal((await image('https://elsewhere.ca/a.jpg')).status, 403, 'host not on the page');
    assert.equal((await image('https://cdn.pics.ca/a.jpg', ticket.slice(0, -4) + 'AAAA')).status, 403, 'forged ticket');
    assert.equal((await image('https://cdn.pics.ca/a.jpg', ticket, { 'Sec-Fetch-Site': 'cross-site' })).status, 403, 'other websites');
    assert.equal((await image('https://cdn.pics.ca/page')).status, 404, 'not an image');
    assert.equal(seen.some((u) => u.includes('elsewhere')), false);
  });
  assert.equal(m.puts.length, 0);
});

test('import: refuses social pages, private redirects and our own site', async () => {
  const { env } = envFor();
  const go = (url: string) => handlePreviewSite(apiRequest('/api/preview/site', { url }), env);
  const redirect = (to: string) => () => new Response(null, { status: 302, headers: { location: to } });
  await withFetch({ 'https://a.ca/': redirect('http://169.254.169.254/'), 'https://b.ca/': redirect('https://www.facebook.com/roy') }, async (seen) => {
    assert.equal((await (await go('facebook.com/roy')).json() as any).code, 'social');
    assert.equal((await (await go('https://b.ca')).json() as any).code, 'social', 'a domain that only forwards to Facebook');
    assert.equal((await (await go('https://a.ca')).json() as any).code, 'unreachable');
    assert.notEqual((await go('https://webao.ca')).status, 200);
    assert.equal(seen.some((u) => /169\.254|facebook|webao/.test(u)), false);
  });
  assert.equal((await handlePreviewSite(apiRequest('/api/preview/site', { url: 'a.ca' }, { origin: 'https://evil.example' }), env)).status, 403);
  env.IMPORT_LIMIT = { limit: async () => ({ success: false }) };
  assert.equal((await go('a.ca')).status, 429);
});

test('old encodings are read as declared', () => {
  const latin = Uint8Array.from(Buffer.from('<meta charset="iso-8859-1">Montréal', 'latin1'));
  assert.match(decodeText(latin, 'text/html'), /Montréal/);
  assert.deepEqual(hostsIn('<a href="https://www.facebook.com/x"></a><img src="//cdn.x.ca/a.jpg">', 'www.x.ca'), ['x.ca', 'cdn.x.ca']);
});
