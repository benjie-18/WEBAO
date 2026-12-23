/**
 * Reads a business's current website and picks out what its new one needs:
 * name, logo, photos, services, phone, address, hours, licence, colours and
 * their own words. Pure functions over parsed documents, so the browser does
 * the work (worker/site-import.ts only fetches) and tests run on jsdom.
 *
 * Rule: everything returned is copied from their pages. Nothing is guessed
 * or written for them, because the preview carries their real name. What
 * can't be found stays out, and the preview keeps its marked empty slot.
 */
import type { Locale } from "./i18n/config";

export interface Page { url: string; doc: Document }
export interface Service { name: string; text: string }
export interface Quote { text: string; author: string }
export interface SiteFacts {
  url: string;
  host: string;
  name: string;
  trade: string;
  lang: Locale;
  phone: string;
  email: string;
  city: string;
  address: string;
  hours: { days: string; time: string }[];
  licence: string;
  headline: string;
  intro: string;
  about: string;
  services: Service[];
  quotes: Quote[];
  /** Best first. The browser loads them and keeps the ones that work. */
  logos: string[];
  photos: string[];
  /** Brand colours from their styles, strongest first. */
  colors: string[];
}

// ── Small helpers ──────────────────────────────────────────────────────────

const tidy = (s: unknown) => String(s ?? "").replace(/[\s\u00a0\u200b]+/g, " ").trim();
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const text = (el: Element | null | undefined) => {
  if (!el) return "";
  // textContent glues "<li>A</li><li>B</li>" and <br> lines together.
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll("script,style,noscript,svg,template").forEach((x) => x.remove());
  copy.querySelectorAll("br,p,div,li,h1,h2,h3,h4,span,a").forEach((x) => x.after(" "));
  return tidy(copy.textContent).replace(/ +([.,])(?=\s|$)/g, "$1");
};
const meta = (doc: Document, ...names: string[]) => {
  for (const n of names) {
    const v = tidy(doc.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.getAttribute("content"));
    if (v) return v;
  }
  return "";
};
const abs = (raw: string | null | undefined, base: string) => {
  const v = (raw || "").trim();
  if (!v || /^(data|javascript|mailto|tel|blob):/i.test(v) || v.startsWith("#")) return "";
  try {
    const u = new URL(v, base);
    u.hash = "";
    return /^https?:$/.test(u.protocol) ? u.toString() : "";
  } catch { return ""; }
};
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const uniq = <T,>(list: T[], key: (x: T) => string = String) => {
  const seen = new Set<string>();
  return list.filter((x) => { const k = key(x); if (!k || seen.has(k)) return false; seen.add(k); return true; });
};
/** Whole sentences up to `max` characters; never a cut-off thought. */
export function sentences(s: string, max: number): string {
  const t = tidy(s);
  if (t.length <= max) return t;
  const parts = t.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [];
  let out = "";
  for (const p of parts) { if ((out + p).length > max) break; out += p; }
  return tidy(out);
}

/** Every JSON-LD node on the page, flattened. */
function linked(doc: Document): any[] {
  const out: any[] = [];
  const walk = (n: any, depth: number) => {
    if (!n || typeof n !== "object" || depth > 5) return;
    if (Array.isArray(n)) { n.forEach((x) => walk(x, depth + 1)); return; }
    if (n["@type"]) out.push(n);
    Object.values(n).forEach((v) => walk(v, depth + 1));
  };
  doc.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
    try { walk(JSON.parse(s.textContent || ""), 0); } catch { /* malformed: ignore */ }
  });
  return out;
}
const typed = (n: any, re: RegExp) => [n["@type"]].flat().some((t) => re.test(String(t)));
const NOT_BUSINESS = /^(WebSite|WebPage|BreadcrumbList|ListItem|ImageObject|Person|SearchAction|PostalAddress|Review|Rating|AggregateRating|Offer|Service|Article|BlogPosting|FAQPage|Question|Answer|EntryPoint|ReadAction|PropertyValueSpecification|GeoCoordinates|ContactPoint|OpeningHoursSpecification|OfferCatalog|City|Place|AdministrativeArea|CollectionPage|SiteNavigationElement|Country|State|WPHeader|WPFooter|Product|Brand|VideoObject)$/;
const businesses = (doc: Document) => linked(doc).filter((n) => tidy(n.name) && !typed(n, NOT_BUSINESS));

// ── Which other pages to read ──────────────────────────────────────────────

const PAGE_KINDS: [string, RegExp][] = [
  ["services", /\b(nos-|our-|all-)?services?\b|\bprestations?\b|\bmenu\b|\bsoins\b/],
  ["about", /\babout\b|\ba-propos\b|\bapropos\b|\bqui-sommes|\bnotre-(histoire|equipe|entreprise)|\bour-(story|team|company)|\bcompany\b|\bentreprise\b/],
  ["gallery", /\bgaler(ie|y)\b|\bgaller(y|ies)\b|\bportfolio\b|\brealisations?\b|\bprojets?\b|\bprojects?\b|\bour-work\b|\bphotos?\b|\btravaux\b/],
  ["contact", /\bcontact|\bnous-joindre\b|\bjoindre\b/],
];

/** The page in the visitor's language, if their site has one. */
export function otherLanguage(home: Page, lang: Locale): string {
  if (findLang(home, lang) === lang) return "";
  for (const l of home.doc.querySelectorAll('link[rel~="alternate"][hreflang]')) {
    if (plain(l.getAttribute("hreflang") || "").startsWith(lang)) {
      const url = abs(l.getAttribute("href"), home.url);
      if (url && url !== home.url && hostOf(url) === hostOf(home.url)) return url;
    }
  }
  return "";
}

/** Up to three pages and two stylesheets worth a second request. */
export function pagesToRead(home: Page): string[] {
  const own = hostOf(home.url);
  const links = uniq([...home.doc.querySelectorAll("a[href]")].map((a) => ({
    url: abs(a.getAttribute("href"), home.url).replace(/\?.*$/, ""),
    // "/fr/nos-services/" and "Nos services" both count.
    words: plain(`${text(a)} `).replace(/\s+/g, "-"),
  })).filter((l) => l.url && hostOf(l.url) === own && !/\.(pdf|jpe?g|png|webp|zip|docx?)$/i.test(l.url)), (l) => l.url);
  const same = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  const chosen: string[] = [];
  for (const [, re] of PAGE_KINDS) {
    const hits = links.filter((l) => {
      let path = "";
      try { path = plain(decodeURIComponent(new URL(l.url).pathname)); } catch { return false; }
      return same(l.url) !== same(home.url) && !chosen.includes(l.url) && (re.test(path.replace(/[/_]/g, "-")) || re.test(l.words));
    }).sort((a, b) => a.url.length - b.url.length); // the section page, not a page inside it
    if (hits[0]) chosen.push(hits[0].url);
  }
  const css = uniq([...home.doc.querySelectorAll('link[rel~="stylesheet"][href]')].map((l) => abs(l.getAttribute("href"), home.url)))
    .filter((u) => u && !/font|ico(n|moon)|bootstrap|lightgallery|wp-includes|swiper|slick|lightbox|animate|cookie|recaptcha|dashicons|woocommerce|block-library|sbi|widget/i.test(u.split("/").slice(3).join("/")))
    // Page-builder colour files and theme styles say the most.
    .sort((a, b) => cssRank(b) - cssRank(a)).slice(0, 2);
  return [...chosen.slice(0, 5 - css.length), ...css];
}
const cssRank = (u: string) => (/elementor\/css\/post-|global|custom|theme-?\w*\.css|et-|divi/i.test(u) ? 2 : 0) + (/\/themes\/|main|style|app/i.test(u) ? 1 : 0);

// ── Name, place, contact ───────────────────────────────────────────────────

const GENERIC = /^(accueil|home( ?page)?|bienvenue|welcome|index|untitled|site web|website|page d'accueil|contact|services|my site|mon site)$/;
const squash = (s: string) => plain(s).replace(/&/g, "et").replace(/[^a-z0-9]/g, "");

function findName(home: Page): string {
  const { doc } = home;
  const own = squash(hostOf(home.url).split(".")[0].replace(/-/g, ""));
  const split = (s: string) => s.split(/\s+[|–—•·:»]\s*|\s+-\s+|\s*\|\s*/).map(tidy);
  const options: [string, number][] = [];
  const add = (s: string, base: number) => split(s).forEach((p, i, all) => {
    if (p.length < 2 || p.length > 60 || GENERIC.test(plain(p))) return;
    const k = squash(p);
    let score = base - p.length / 30 + (all.length > 1 && i === all.length - 1 ? 0.3 : 0);
    if (k && own.length > 3 && (own.includes(k) || k.includes(own))) score += 4;
    else score += 3 * plain(p).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && own.includes(w)).reduce((n, w) => n + w.length, 0) / Math.max(own.length, 6);
    options.push([p, score]);
  });
  businesses(doc).forEach((b) => add(tidy(b.name), 3));
  linked(doc).filter((n) => typed(n, /^WebSite$/)).forEach((n) => add(tidy(n.name), 2));
  add(meta(doc, "og:site_name", "application-name"), 2.5);
  add(tidy(doc.title), 1.5);
  add(meta(doc, "og:title"), 1);
  doc.querySelectorAll('header img[alt], [class*="logo" i] img[alt], img[class*="logo" i][alt]').forEach((i) => add(tidy(i.getAttribute("alt")).replace(/\s*\blogo\b\s*(de|du|of)?\s*/i, " ").trim(), 1));
  // "Couvreur GP" over "CouvreurGP" when both are on the page.
  options.sort((a, b) => b[1] - a[1]);
  const best = options[0]?.[0] || "";
  const spaced = options.find(([o]) => squash(o) === squash(best) && o.split(" ").length > best.split(" ").length);
  const name = spaced?.[0] || best;
  return name.replace(/[,\s]+(home|accueil)$/i, "").slice(0, 48);
}

export function formatPhone(raw: string): string {
  let d = raw.replace(/(?:ext|poste|x)\.?\s*\d+$/i, "").replace(/\D/g, "");
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) ? `${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6)}` : "";
}
function findPhone(pages: Page[]): string {
  const count = new Map<string, number>();
  const add = (raw: string, w: number) => { const p = formatPhone(raw); if (p) count.set(p, (count.get(p) || 0) + w); };
  pages.forEach(({ doc }, i) => {
    businesses(doc).forEach((b) => add(tidy(b.telephone), 3));
    doc.querySelectorAll('a[href^="tel:" i]').forEach((a) => {
      let to = a.getAttribute("href")!.slice(4);
      try { to = decodeURIComponent(to); } catch { /* keep as written */ }
      add(to, i ? 1 : 2);
    });
    for (const m of text(doc.body).matchAll(/(?:\+?1[\s.-]?)?\(?\b[2-9]\d{2}\)?[\s.-]{0,2}[2-9]\d{2}[\s.-]\d{4}\b/g)) add(m[0], 0.5);
  });
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

const CITIES = ["Montréal", "Montreal", "Laval", "Longueuil", "Québec City", "Gatineau", "Ottawa", "Sherbrooke", "Trois-Rivières", "Terrebonne", "Brossard", "Repentigny", "Saint-Jérôme", "Mirabel", "Blainville", "Boisbriand", "Sainte-Thérèse", "Saint-Eustache", "Mascouche", "L'Assomption", "Joliette", "Drummondville", "Granby", "Saint-Hyacinthe", "Saint-Jean-sur-Richelieu", "Châteauguay", "Vaudreuil-Dorion", "Salaberry-de-Valleyfield", "Boucherville", "Varennes", "Sainte-Julie", "Saint-Bruno-de-Montarville", "Beloeil", "Chambly", "La Prairie", "Candiac", "Saint-Lambert", "Dorval", "Pointe-Claire", "Kirkland", "Beaconsfield", "Dollard-des-Ormeaux", "Pierrefonds", "Lachine", "LaSalle", "Verdun", "Saint-Laurent", "Saint-Léonard", "Anjou", "Lévis", "Saguenay", "Rimouski", "Shawinigan", "Victoriaville", "Saint-Lazare", "Hudson", "West Island", "Toronto", "Mississauga", "Brampton", "Hamilton", "London", "Kingston", "Cornwall", "Vancouver", "Calgary", "Edmonton", "Winnipeg", "Halifax", "Moncton"];
const PROV = "(?:QC|Qc|PQ|Qu[ée]bec|QUEBEC|QU[ÉE]BEC|ON|Ont\\.?|Ontario|NB|NS|BC|AB|MB|SK)";
const ADDRESS = new RegExp(`(\\d{1,5}(?:-\\d{1,5})?[A-Za-z]?,?\\s+[^\\n|•·<>:!?@]{4,60}?)[,\\s]+([A-ZÀ-Ü][A-Za-zÀ-ÿ'’.-]+(?:[ -][A-ZÀ-Ü][A-Za-zÀ-ÿ'’.-]+){0,3})[,\\s]*\\(?${PROV}\\)?[,.\\s]*(?:Canada[,\\s]*)?([A-Za-z]\\d[A-Za-z]\\s?\\d[A-Za-z]\\d)`);
const postal = (s: string) => s.toUpperCase().replace(/\s/g, "").replace(/^(...)(...)$/, "$1 $2");

function findPlace(pages: Page[]): { city: string; address: string } {
  for (const { doc } of pages) {
    for (const n of linked(doc)) {
      const a = typed(n, /^PostalAddress$/) ? n : null;
      const city = tidy(a?.addressLocality).split(",")[0];
      if (!city || city.length > 40) continue;
      const street = tidy(a.streetAddress);
      const zip = postal(tidy(a.postalCode));
      return { city, address: street && street.length < 70 ? tidy([street.includes(city) ? street : `${street}, ${city}`, zip].filter(Boolean).join(" ")) : "" };
    }
  }
  for (const { doc } of pages) {
    const m = ADDRESS.exec(text(doc.body));
    if (!m) continue;
    // "6055 Chemin St-François Saint-Laurent": end the street at a known town.
    const whole = tidy(`${m[1]} ${m[2]}`).replace(/^\d{3}-\d{4}\s+/, "").replace(/^(\d+),\s*/, "$1 ");
    const town = CITIES.filter((c) => plain(whole).endsWith(` ${plain(c)}`)).sort((a, b) => b.length - a.length)[0];
    if (town) return { city: town, address: `${tidy(whole.slice(0, -town.length)).replace(/,$/, "")}, ${town} ${postal(m[3])}` };
    // "Saint-François, Road Dorval": the street type belongs to the street.
    const [, type, city] = /^((?:Road|Street|Avenue|Ave|Blvd|Boul|Rue|Est|Ouest|East|West|Nord|Sud|North|South|O|E)\.?)\s+(.+)$/.exec(m[2]) || ["", "", m[2]];
    return { city: tidy(city), address: tidy(`${tidy(`${m[1].replace(/,$/, "")} ${type}`)}, ${city} ${postal(m[3])}`) };
  }
  // No address: the town their own title or headings lead with.
  const lead = [pages[0].doc.title, text(pages[0].doc.querySelector("h1")), meta(pages[0].doc, "description", "og:description")].map(plain).join(" · ");
  const at = CITIES.map((c) => [c, lead.search(new RegExp(`(^|[^a-z])${plain(c)}([^a-z]|$)`))] as const).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
  return { city: at[0]?.[0] || "", address: "" };
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY_NAMES: Record<Locale, string[]> = { en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], fr: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"] };
function findHours(pages: Page[], lang: Locale): SiteFacts["hours"] {
  const week: string[] = [];
  const clock = (v: unknown) => { const m = /^(\d{1,2}):(\d{2})/.exec(tidy(v)); return m ? (lang === "fr" ? `${+m[1]} h${m[2] === "00" ? "" : ` ${m[2]}`}` : `${+m[1] % 12 || 12}${m[2] === "00" ? "" : `:${m[2]}`} ${+m[1] < 12 || +m[1] === 24 ? "am" : "pm"}`) : ""; };
  for (const { doc } of pages) {
    for (const n of linked(doc).filter((x) => typed(x, /^OpeningHoursSpecification$/))) {
      const from = tidy(n.opens).slice(0, 5), to = tidy(n.closes).slice(0, 5);
      const all = (from === "00:00" || from === "0:00") && /^(23:59|24:00|00:00)$/.test(to);
      const time = all ? "24 h" : clock(from) && clock(to) ? `${clock(from)} – ${clock(to)}` : "";
      if (!time) continue;
      [n.dayOfWeek].flat().forEach((d) => { const i = DAYS.findIndex((x) => tidy(d).endsWith(x)); if (i >= 0) week[i] ||= time; });
    }
    if (week.length) break;
  }
  const out: SiteFacts["hours"] = [];
  const names = DAY_NAMES[lang];
  for (let i = 0; i < 7; i++) {
    if (!week[i]) continue;
    let j = i;
    while (week[j + 1] === week[i]) j++;
    out.push({ days: i === j ? names[i] : `${names[i]} – ${names[j]}`, time: week[i] });
    i = j;
  }
  return out;
}

// ── What they do ───────────────────────────────────────────────────────────

const TRADE_WORDS: Record<string, RegExp> = {
  plumbers: /plomb(ier|erie)|plumb(er|ing)|debouchage|drain|chauffe-eau|water heater/g,
  electricians: /electricien|electrician|electrical|electrique|borne de recharge|ev charger/g,
  roofers: /toiture|couvreur|roof(er|ing|s)?\b|bardeau|shingle/g,
  hvac: /chauffage|climatisation|thermopompe|hvac|heat pump|furnace|fournaise|air condition|ventilation/g,
  landscapers: /paysag|landscap|amenagement exterieur|pave uni|paver|deneigement|snow removal|gazon|lawn|tonte/g,
  renovation: /renovation|remodel|entrepreneur general|general contractor|construction|cuisines? et salles? de bain|basement/g,
  movers: /demenag|\bmov(ers|ing)\b/g,
  restaurants: /restaurant|\bmenu\b|bistro|cuisine (italienne|francaise|libanaise|quebecoise)|pizz|brunch|takeout|pour emporter|traiteur/g,
};
export function findTrade(pages: Page[]): string {
  const { doc, url } = pages[0];
  const loud = plain(`${doc.title} ${hostOf(url)} ${meta(doc, "description", "og:description", "og:site_name")} ${text(doc.querySelector("h1"))}`);
  const quiet = plain([...doc.querySelectorAll("h2,h3,nav a")].map(text).join(" "));
  const hits = (s: string, re: RegExp) => (s.match(re) || []).length;
  const ranked = Object.entries(TRADE_WORDS).map(([id, re]) => [id, 5 * hits(loud, re) + Math.min(hits(quiet, re), 12)] as const).sort((a, b) => b[1] - a[1]);
  return ranked[0][1] >= 5 ? ranked[0][0] : "other";
}

const NOT_SERVICE = /^(nos |our |all |tous (nos|les) )?(services?|prestations?|menu|accueil|home|contact.*|about.*|a propos.*|blog.*|news|nouvelles|faq.*|galer.*|galler.*|portfolio|realisations?|projets?|projects?|carri?e?re?s?|jobs?|emplois?|equipe|team|temoignages?.*|testimonials?|reviews?|avis.*|english|francais|fr|en|login|connexion|soumission.*|.*\b(quote|estimate|devis)\b.*|en savoir.*|lire.*|voir.*|read more|learn more|view.*|see .*|call.*|appel.*|suivez.*|follow.*|politique.*|privacy.*|terms.*|conditions.*|heures.*|hours.*|adresse|address|coordonnees.*|get in touch.*|nous joindre|pourquoi.*|why.*|how .*|comment .*|partenaires?|partners?|certifications?|financ.*|promotions?|specials?|service areas?.*|areas .*|territoires?.*|secteurs?.*|zones? .*|shop|boutique|cart|panier|navigation.*|liens.*|links|quick links|useful links|newsletter.*|infolettre.*|copyright.*|residentiel|commercial|residential|location|localisation|cookies?.*|.*\bcookies?\b.*|notre .*|nos .*|our .*|votre .*|your .*|welcome.*|bienvenue.*|what .*|qui .*|who .*|step.*|etape.*|follow|social.*|start typing.*|.*\b(cart|panier|recherche|search)\b.*|extras?|email|courriel|telephone|phone|mission|vision|valeurs?|values?|garanties?|warranty)$/;
// Promises, not services: "Trust and honesty", "Free quotes", "Qualité".
const VALUE = /honnete|honest|\btrust|confiance|transparen|qualit|\bprix\b|\bprices?\b|pricing|affordab|abordab|gratuit|\bfree\b|garanti|guarante|warrant|licen[sc]|insured|assur(e|ance)|certifi|normes|durer|proprete|cleanliness|rapid|fast|quick|fiab|reliab|experien|expert|professional(ism)?$|professionnel(le)?s?$|satisf|conseil|advice|evaluation|engage|commit|respect|ponctu|punctual|securit|safety|customer|clientele|\bclients?\b|disponib|availab|depuis|since|years|\bans\b|communaut|community|local(e|ly)?$|solutions? faites|livraison$|devis|estim|avis\b|merci|thank|besoins|needs|inspir|decouvr|discover|choisi|choose|choix|choice|contact|equipe|team|recent|proces|a votre|bonjour|hello|faites|laissez|let us|\bwe\b|\bnous\b|\bvous\b|\byou\b/;
const WORK = /repar|repair|install|remplac|replac|entretien|mainten|nettoy|clean|inspect|renov|construct|debouch|drain|toit|roof|plomb|plumb|bardeau|shingle|membrane|chauffe|heat|cool|clim|electri|panneau|panel|eclairage|light|urgence|emergency|deneig|snow|pave|paver|pelouse|lawn|jardin|garden|amenag|design|cuisine|kitchen|salle|bath|sous-sol|basement|peintur|paint|fenetre|window|porte|door|gout|demenag|moving|coupe|color|coiff|hair|massage|soin|facial|manucure|nail|mecani|brake|frein|pneu|tire|traiteur|catering|livraison|delivery|photo|excav|beton|concrete|asphalt|cloture|fence|arbre|tree|isolation|insulat|ventil|gaz|gas|pompe|pump|bain|toilet|robinet|faucet|fuite|leak|commerc|resident|industri/;
function serviceName(raw: string): string {
  const s = tidy(raw).replace(/^[\d.\-–•✓✔→>\s]+|[:→›»>\s]+$/g, "");
  if (s.length < 3 || s.length > 46 || s.split(" ").length > 6 || /[?!@]|\d{3}|\.\s|\.$/.test(s) || NOT_SERVICE.test(plain(s)) || VALUE.test(plain(s))) return "";
  // Old sites shout. Sentence case reads better, and says the same thing.
  const calm = s === s.toUpperCase() && s.length > 5 ? s.toLowerCase() : s;
  return calm[0].toUpperCase() + calm.slice(1);
}
/** The words that follow a heading, before the next heading. */
function textAfter(h: Element): string {
  const usable = (el: Element | null) => { const t = text(el); return t.length >= 24 && !/lorem ipsum/i.test(t) ? t : ""; };
  let el: Element | null = h;
  for (let up = 0; up < 4 && el; up++) {
    for (let n: Element | null = el.nextElementSibling, i = 0; n && i < 3; n = n.nextElementSibling, i++) {
      if (/^H[1-4]$/.test(n.tagName) || n.querySelector("h1,h2,h3,h4")) return "";
      const t = usable(n.tagName === "P" ? n : n.querySelector("p") || (n.children.length < 3 ? n : null));
      if (t) return t;
    }
    el = el.parentElement;
    // Out of this card and into its neighbours: stop.
    if (el && el.querySelectorAll("h2,h3,h4").length > 1) break;
  }
  return "";
}

function findServices(pages: Page[], name: string): Service[] {
  const lists: { list: Service[]; score: number }[] = [];
  const add = (raw: { name: string; text?: string }[], bonus: number) => {
    const list = uniq(raw.map((s) => ({ name: serviceName(s.name), text: /\$|\bempty\b/.test(s.text || "") ? "" : sentences(s.text || "", 150) })), (s) => plain(s.name)).filter((s) => !squash(name).includes(squash(s.name)));
    if (list.length < 3) return;
    const good = list.slice(0, 6);
    lists.push({ list, score: bonus + good.length + good.filter((s) => s.text).length * 0.9 + good.filter((s) => WORK.test(plain(s.name))).length });
  };
  const SECTION = /\bservices?\b|\bprestations?\b|\bspecialites?\b|\bexpertises?\b|\bwhat we (do|offer)\b|\bce qu'on (fait|offre)\b|\bsoins\b/;
  for (const { doc, url } of pages) {
    const isServices = PAGE_KINDS[0][1].test(plain(url).replace(/[/_]/g, "-"));
    add(linked(doc).filter((n) => typed(n, /^Service$/)).map((n) => ({ name: tidy(n.name), text: tidy(n.description) })), 2);
    // Menu entries under "Services".
    doc.querySelectorAll("li").forEach((li) => {
      const label = li.querySelector(":scope > a, :scope > span, :scope > button, :scope > div > a");
      const sub = li.querySelector("ul");
      if (label && sub && SECTION.test(plain(text(label)))) add([...sub.querySelectorAll(":scope > li > a, :scope > li > div > a")].map((a) => ({ name: text(a) })), 1.5);
    });
    // Links that live under /services/.
    add([...doc.querySelectorAll('a[href*="/service"]')].filter((a) => /\/services?\/[^/]+/.test(a.getAttribute("href") || "")).map((a) => ({ name: text(a.querySelector("h2,h3,h4") || a), text: text(a.querySelector("p")) })), 1);
    // Cards under a "Our services" heading: the smallest box holding 3 or more.
    doc.querySelectorAll("h1,h2,h3").forEach((h) => {
      if (!SECTION.test(plain(text(h)))) return;
      let box = h.parentElement;
      for (let up = 0; up < 6 && box && box !== doc.documentElement; up++, box = box.parentElement) {
        const cards = [...box.querySelectorAll("h3,h4,h2")].filter((x) => x !== h && !!serviceName(text(x)));
        const level = ["H3", "H4", "H2"].map((t) => cards.filter((c) => c.tagName === t)).sort((a, b) => b.length - a.length)[0];
        if (level.length >= 3) { if (level.length <= 14) add(level.map((c) => ({ name: text(c), text: textAfter(c) })), 2.5); break; }
      }
    });
    if (isServices) for (const t of ["h2", "h3"]) add([...doc.querySelectorAll(t)].filter((h) => !h.closest("footer,header,nav,aside")).map((h) => ({ name: text(h), text: textAfter(h) })), 1);
  }
  lists.sort((a, b) => b.score - a.score);
  if (!lists.length) return [];
  // Borrow a missing description from another list that names the same thing.
  const words = new Map(lists.flatMap((l) => l.list).filter((s) => s.text).map((s) => [plain(s.name), s.text]));
  const top = lists[0].list.map((s) => ({ ...s, text: s.text || words.get(plain(s.name)) || "" }));
  // The same sentence under every card is a layout quirk, not a description.
  const repeats = new Map<string, number>();
  top.forEach((s) => repeats.set(s.text, (repeats.get(s.text) || 0) + 1));
  return top.map((s) => (repeats.get(s.text)! > 1 ? { ...s, text: "" } : s)).slice(0, 6);
}

// ── Their own words ────────────────────────────────────────────────────────

const JUNK = /cookie|javascript|lorem ipsum|copyright|tous droits|all rights|politique de|privacy policy|newsletter|infolettre|consent|captcha|browser|\bwordpress\b/i;
function paragraphs(root: Element | null): string[] {
  return uniq([...(root?.querySelectorAll("p") || [])].filter((p) => !p.closest("footer,nav,header,form,blockquote,[class*='testimon' i],[class*='review' i],[class*='temoign' i]"))
    .map(text).filter((t) => t.length >= 80 && !JUNK.test(t) && !/^[«"“]/.test(t)));
}
function findAbout(pages: Page[]): string {
  const ABOUT = PAGE_KINDS[1][1];
  const page = pages.find((p, i) => i > 0 && ABOUT.test(plain(p.url).replace(/[/_]/g, "-")));
  let found = page ? paragraphs(page.doc.body) : [];
  if (!found.length) {
    const h = [...pages[0].doc.querySelectorAll("h1,h2,h3")].find((x) => ABOUT.test(plain(text(x)).replace(/\s+/g, "-")));
    for (let box = h?.parentElement, up = 0; box && up < 4 && !found.length; up++, box = box.parentElement) found = paragraphs(box);
  }
  if (!found.length) found = paragraphs(pages[0].doc.body);
  let out = sentences(found[0] || "", 380);
  if (out && out.length < 180 && found[1]) out = sentences(`${out} ${found[1]}`, 380) || out;
  return out;
}
function findIntro(home: Page): string {
  const d = meta(home.doc, "description", "og:description");
  if (!d || /\[…\]|\[&hellip;\]|…$|\.\.\.$/.test(d) || JUNK.test(d)) return "";
  const s = sentences(d.replace(/\s*[|►➤✓✔☎].*$/, ""), 190);
  return s.length >= 40 ? s : "";
}
function findHeadline(home: Page): string {
  const h = text(home.doc.querySelector("h1"));
  return h !== h.toUpperCase() && h.length >= 12 && h.length <= 70 && !GENERIC.test(plain(h)) && !/^(welcome|bienvenue|contact|rbq|merci|thank)/i.test(h) && !/\d{4}/.test(h) ? h : "";
}
function findQuotes(pages: Page[]): Quote[] {
  const out: Quote[] = [];
  const add = (body: string, author: string) => {
    const t = tidy(body).replace(/^[«"“”\s]+|[»"“”\s]+$/g, "");
    if (t.length >= 40 && t.length <= 280 && !JUNK.test(t)) out.push({ text: t, author: author.length < 40 ? author.replace(/^[-–—\s]+/, "") : "" });
  };
  for (const { doc } of pages) {
    linked(doc).filter((n) => typed(n, /^Review$/)).forEach((n) => add(tidy(n.reviewBody), tidy(n.author?.name || n.author)));
    doc.querySelectorAll("blockquote, .elementor-testimonial, .testimonial, .testimonial-item, .temoignage").forEach((b) => {
      const by = b.querySelector("cite, footer, [class*='name' i], [class*='author' i]") || (b.nextElementSibling?.matches("cite") ? b.nextElementSibling : null);
      const body = b.querySelector("[class*='content' i], [class*='text' i], p") || b;
      // Unsigned text in a box could be a slogan: only keep signed ones.
      const author = text(by);
      if (author) add(text(body).replace(author, ""), author);
    });
  }
  return uniq(out, (q) => plain(q.text).slice(0, 60)).slice(0, 3);
}

// ── Pictures ───────────────────────────────────────────────────────────────

/** Ask common site builders for a sharp copy instead of the thumbnail. */
export function sharper(url: string): string {
  const wix = /^(https?:\/\/static\.wixstatic\.com\/media\/([^/]+))\/v1\//.exec(url);
  if (wix) return `${wix[1]}/v1/fit/w_1600,h_1200,q_85/${wix[2]}`;
  if (/\bimages\.squarespace-cdn\.com|static1\.squarespace\.com/.test(url)) return `${url.split("?")[0]}?format=1500w`;
  // WordPress keeps the original next to its "-300x200" copy.
  if (/\/wp-content\/uploads\//.test(url)) return url.replace(/-(\d{2,3})x(\d{2,3})(?=\.(jpe?g|png|webp)$)/i, "");
  if (/img\d*\.wsimg\.com\/isteam/.test(url)) return `${url.split("/:/")[0]}/:/rs=w:1500`;
  return url;
}
function bestSource(el: Element, base: string): string {
  const sets = [el.getAttribute("data-srcset"), el.getAttribute("data-lazy-srcset"), el.getAttribute("srcset"), ...[...(el.closest("picture")?.querySelectorAll("source") || [])].map((s) => s.getAttribute("srcset") || s.getAttribute("data-srcset"))];
  const options: [string, number][] = [];
  for (const set of sets) for (const m of (set || "").matchAll(/([^\s,][^\s]*)\s+(\d+(?:\.\d+)?)(w|x)/g)) options.push([m[1], m[3] === "x" ? +m[2] * 700 : +m[2]]);
  options.sort((a, b) => a[1] - b[1]);
  const wide = options.find(([, w]) => w >= 1200) || options.at(-1);
  const plainSrc = ["data-src", "data-lazy-src", "data-original", "data-lazy", "data-bg", "src"].map((a) => abs(el.getAttribute(a), base)).find(Boolean) || "";
  return sharper(wide && wide[1] >= 500 ? abs(wide[0], base) || plainSrc : plainSrc);
}
const styleUrls = (css: string, base: string) => [...css.matchAll(/url\(\s*(?:&quot;|["'])?([^"')]+?)(?:&quot;|["'])?\s*\)/g)].map((m) => abs(m[1], base)).filter(Boolean);
const NOT_PHOTO = /logo|icon|icone|sprite|favicon|badge|visa|mastercard|paypal|interac|flag|drapeau|avatar|gravatar|pixel|placeholder|loader|spinner|certifi|partner|partenaire|sceau|\bseal\b|\bstars?\b|etoile|arrow|fleche|pattern|motif|bg-?shape|divider|google|facebook|captcha|\bmap\b|carte-|transparent|blank|wave|\brbq\b|\bapchq\b|\bcaa\b|\bbbb\b|\bccq\b|\biko\b|\bgaf\b|\bbp\b|emoji|cmmtq|cnesst|acq\b|signature|coupon|sloppyframe|payment|banner-ad/i;
const fileOf = (u: string) => { try { return decodeURIComponent(/wixstatic\.com\/media\/([^/]+)/.exec(u)?.[1] || new URL(u).pathname.split("/").pop() || ""); } catch { return u; } };
const picKey = (u: string) => plain(fileOf(u)).replace(/-(\d+x\d+|scaled|e\d{10,}|copy|min)(?=\.|$)/g, "").replace(/\.(webp|avif|jpe?g|png)(\.webp)?$/, "");

function findPhotos(pages: Page[], sheets: string[], logos: string[]): string[] {
  const found = new Map<string, { url: string; score: number }>();
  const taken = new Set(logos.map(picKey));
  const add = (url: string, score: number, alt = "") => {
    if (!url || /\.(svg|gif|ico)(\?|$)/i.test(url) || /googleusercontent\.com|ggpht\.com|gravatar|maps\.g/i.test(url) || NOT_PHOTO.test(`${fileOf(url)} ${alt}`)) return;
    const key = picKey(url);
    if (!key || taken.has(key)) return;
    const had = found.get(key);
    if (!had) found.set(key, { url, score });
    else had.score = Math.max(had.score, score) + 0.4;
  };
  pages.forEach(({ doc, url }, p) => {
    const gallery = PAGE_KINDS[2][1].test(plain(url).replace(/[/_]/g, "-"));
    add(abs(meta(doc, "og:image"), url), p ? 1 : 4);
    [...doc.querySelectorAll("img")].forEach((img, i) => {
      const w = Number(img.getAttribute("width")) || 0, h = Number(img.getAttribute("height")) || 0;
      if ((w && w < 220) || (h && h < 160)) return;
      let score = 3 - i * 0.03 + (gallery ? 1.5 : 0) + (w >= 700 ? 1 : 0) + (w && h && w > h ? 0.5 : 0);
      if (img.closest("header,nav,footer")) score -= 2.5;
      if (img.closest('[class*="partner" i],[class*="client" i],[class*="certif" i],[class*="brand" i]')) score -= 3;
      add(bestSource(img, url), score, `${img.getAttribute("alt") || ""} ${img.className}`);
    });
    doc.querySelectorAll('[style*="url("],[data-bg],[data-background]').forEach((el) => {
      if (el.tagName === "IMG") return;
      [...styleUrls(el.getAttribute("style") || "", url), abs(el.getAttribute("data-bg") || el.getAttribute("data-background"), url)].forEach((u) => add(sharper(u), 3.2));
    });
    // Full-size files that gallery thumbnails link to.
    doc.querySelectorAll("a[href]").forEach((a) => { const u = abs(a.getAttribute("href"), url); if (/\.(jpe?g|webp|png)$/i.test(u) && a.querySelector("img")) add(u, gallery ? 5 : 4); });
    doc.querySelectorAll("style").forEach((s) => styleUrls(s.textContent || "", url).forEach((u) => /\.(jpe?g|webp|png|avif)/i.test(u) && add(u, 2.6)));
  });
  sheets.forEach((s) => styleUrls(s, pages[0].url).slice(0, 30).forEach((u) => /\.(jpe?g|webp|avif)/i.test(u) && add(u, 2.2)));
  return [...found.values()].filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 18).map((x) => x.url);
}

function findLogos(home: Page, name: string): string[] {
  const { doc, url } = home;
  const out: [string, number][] = [];
  const add = (u: string, s: number) => { if (u) out.push([u, s]); };
  const mine = plain(`${name} ${hostOf(url).split(".")[0]}`).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^(les|the|inc|and|plomberie|plumbing|toitures?|roofing|couvreurs?|couvertures?|electrique|electric|renovations?|construction|services?|groupe|group|restaurant|coiffure|salon|entreprises?|company)$/.test(w));
  const top = doc.querySelector("header, [class*='header' i], [id*='header' i], nav");
  doc.querySelectorAll("img").forEach((img, i) => {
    const src = bestSource(img, url);
    const says = `${fileOf(src)} ${img.className} ${img.id} ${img.getAttribute("alt") || ""} ${img.parentElement?.className || ""} ${img.closest("a")?.className || ""}`;
    const inTop = !!top?.contains(img);
    const link = img.closest("a")?.getAttribute("href");
    const toHome = link != null && abs(link, url).replace(/\/$/, "").split("/").length <= 4;
    let s = 0;
    if (/logo/i.test(says)) s += 3;
    // Their own name on the file beats another brand's "logo-something.png".
    if (s && mine.some((w) => plain(`${fileOf(src)} ${img.getAttribute("alt") || ""}`).includes(w))) s += 4;
    if (inTop) s += 2;
    if (toHome) s += 1.5;
    if (img.closest("footer")) s -= 1.5;
    if (/partner|client|certif|association|rbq|apchq|cmmtq|cnesst|iko|\bgaf\b|\bcaa\b|\bbbb\b|google|facebook|flag|drapeau/i.test(says)) s -= 3;
    if (s >= 3) add(src, s - i * 0.02);
  });
  businesses(doc).concat(linked(doc).filter((n) => typed(n, /^Organization$/))).forEach((b) => add(abs(tidy(b.logo?.url || b.logo?.contentUrl || (typeof b.logo === "string" ? b.logo : "")), url), 3.8));
  doc.querySelectorAll('link[rel~="apple-touch-icon"][href]').forEach((l) => add(abs(l.getAttribute("href"), url), 1));
  return uniq(out.sort((a, b) => b[1] - a[1]).map(([u]) => u)).slice(0, 4);
}

// ── Colours ────────────────────────────────────────────────────────────────

/** Hue 0-360, saturation and lightness 0-1. */
export function hsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
/** Could carry a button: neither grey, nor almost white or black. */
export const vivid = (hex: string) => { const [, s, l] = hsl(hex); return s >= 0.3 && l >= 0.14 && l <= 0.68; };
export const hueGap = (a: string, b: string) => { const d = Math.abs(hsl(a)[0] - hsl(b)[0]); return Math.min(d, 360 - d); };
const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
export const toHex = (r: number, g: number, b: number) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

// Colours that ship with WordPress, Bootstrap, Elementor and social buttons.
const STOCK = new Set("#0693e3 #cf2e2e #ff6900 #fcb900 #7bdcb5 #00d084 #8ed1fc #9b51e0 #f78da7 #007bff #0d6efd #28a745 #198754 #dc3545 #ffc107 #17a2b8 #0dcaf0 #0a58ca #0b5ed7 #6610f2 #6f42c1 #fd7e14 #20c997 #d63384 #6ec1e4 #61ce70 #4054b2 #23a455 #3b5998 #1877f2 #1da1f2 #0077b5 #0a66c2 #25d366 #e4405f #ff0000 #0000ff #0000ee #551a8b #cc3366 #c36 #2271b1 #007cba #006ba1 #005a87 #32373c #cd2653 #dd4b39 #00aff0 #bd081c #e60023 #5cb85c #5bc0de #f0ad4e #d9534f #337ab7 #428bca #2ea3f2 #0c71c3 #e02b20 #e09900 #edf000 #7cda24 #8300e9 #0073aa #00a0d2 #0062cc #0069d9 #1e7e34 #218838 #117a8b #138496 #c82333 #bd2130 #0056b3".split(" "));

export function findColors(css: string, themeColor = ""): string[] {
  const score = new Map<string, number>();
  const read = (v: string) => {
    let m = /#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(v);
    if (m) return `#${(m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]).toLowerCase()}`;
    m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+))?/i.exec(v);
    return m && !(m[4] && +m[4] < 0.8) ? toHex(+m[1], +m[2], +m[3]) : "";
  };
  const add = (hex: string, w: number) => { if (hex && vivid(hex) && !STOCK.has(hex)) score.set(hex, (score.get(hex) || 0) + w); };
  add(read(themeColor), 6);
  for (const m of css.matchAll(/(--[\w-]+|background(?:-color)?|color|border(?:-color)?|fill)\s*:\s*([^;{}]{3,80})/gi)) {
    const name = m[1].toLowerCase();
    if (name.startsWith("--")) { if (!name.includes("wp--preset")) add(read(m[2]), /primary|accent|brand|main|secondary/.test(name) ? 8 : 0.5); }
    else add(read(m[2]), name.startsWith("background") ? 1.5 : 1);
  }
  // Near-identical shades are one brand colour.
  const out: string[] = [];
  for (const [hex] of [...score].sort((a, b) => b[1] - a[1])) {
    if (out.every((o) => hueGap(o, hex) > 22)) out.push(hex);
    if (out.length === 3) break;
  }
  return out;
}

/** Counted from the words: plenty of French sites still declare "en". */
export const findLang = (home: Page, fallback: Locale) => langOf(text(home.doc.body), fallback, 8);
function langOf(words: string, fallback: Locale, least = 2): Locale {
  const t = ` ${plain(words).replace(/[^a-z]+/g, " ")} `;
  const n = (words: string) => words.split(" ").reduce((sum, w) => sum + t.split(` ${w} `).length - 1, 0);
  const fr = n("de la le les des du et vous nous pour votre une est en au dans"), en = n("the and of to your we our with for is in a an on");
  return fr + en < least ? fallback : fr > en ? "fr" : "en";
}

// ── All together ───────────────────────────────────────────────────────────

export function readSite(pages: Page[], sheets: string[], fallbackLang: Locale): SiteFacts {
  const home = pages[0];
  const lang = findLang(home, fallbackLang);
  const name = findName(home);
  const logos = findLogos(home, name);
  const inline = [...home.doc.querySelectorAll("style")].map((s) => s.textContent || "").join("\n");
  const attrs = [...home.doc.querySelectorAll('[style*="color"],[bgcolor]')].slice(0, 200).map((e) => `${e.getAttribute("style") || ""};background:${e.getAttribute("bgcolor") || ""}`).join(";");
  const all = pages.map((p) => text(p.doc.body)).join(" ");
  const mail = pages.flatMap((p) => [...p.doc.querySelectorAll('a[href^="mailto:" i]')]).map((a) => a.getAttribute("href")!.slice(7).split("?")[0].trim()).find((m) => /^[^\s@%]+@[^\s@%]+\.[a-z]{2,}$/i.test(m));
  // A translated page often keeps its blurbs in the first language.
  const own = (s: string) => (langOf(s, lang) === lang ? s : "");
  const rbq = /R\.?\s?B\.?\s?Q\.?[^0-9]{0,24}(\d{4})[\s-–]?(\d{4})[\s-–]?(\d{2})\b/i.exec(all);
  return {
    url: home.url, host: hostOf(home.url), name, lang,
    trade: findTrade(pages),
    phone: findPhone(pages),
    email: mail || "",
    ...findPlace(pages),
    hours: findHours(pages, lang),
    licence: rbq ? `RBQ ${rbq[1]}-${rbq[2]}-${rbq[3]}` : "",
    headline: own(findHeadline(home)),
    intro: own(findIntro(home)),
    about: own(findAbout(pages)),
    services: findServices(pages, name).map((s) => ({ ...s, text: own(s.text) })),
    quotes: findQuotes(pages),
    logos,
    photos: findPhotos(pages, sheets, logos),
    colors: findColors(`${sheets.join("\n")}\n${inline}\n${attrs}`, meta(home.doc, "theme-color")),
  };
}
