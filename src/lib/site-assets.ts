/**
 * Browser half of the site import: asks the worker for the pages, reads them
 * (site-import.ts), then looks at every picture before using it. A preview
 * with one blurry icon stretched across the hero is worse than none.
 */
import type { Locale } from "./i18n/config";
import { hsl, hueGap, otherLanguage, pagesToRead, readSite, toHex, vivid, type Page, type SiteFacts } from "./site-import";

export interface Logo {
  src: string;
  /** "light" artwork needs a dark header behind it. */
  tone: "light" | "dark";
}
export interface Photo { src: string; w: number; h: number }
export interface SiteKit {
  facts: SiteFacts | null;
  logo: Logo | null;
  photos: Photo[];
  colors: string[];
}
export type Step = "open" | "read" | "logo" | "photo" | "colors" | "done";
export class SiteImportError extends Error {
  constructor(public code: "address" | "social" | "unreachable" | "limit") { super(code); }
}

/** "plomberie.ca" is an address; "Plomberie Roy inc." is a name. */
export const looksLikeAddress = (v: string) => /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(v.trim());

// ── Looking at pictures ────────────────────────────────────────────────────

function load(src: string, ms = 9000): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image();
    const timer = setTimeout(() => { img.src = ""; done(null); }, ms);
    img.onload = () => { clearTimeout(timer); done(img); };
    img.onerror = () => { clearTimeout(timer); done(null); };
    img.src = src;
  });
}
function pixels(img: HTMLImageElement, w: number, h: number): Uint8ClampedArray | null {
  try {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  } catch { return null; }
}
const near = (d: Uint8ClampedArray, i: number, bg: number[]) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) < 40;

interface Look { clear: number; flat: number; shades: number; print: string }
function look(img: HTMLImageElement): Look | null {
  const n = 48, d = pixels(img, n, n);
  if (!d) return null;
  let clear = 0;
  const shades = new Map<number, number>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 240) { clear++; continue; }
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    shades.set(k, (shades.get(k) || 0) + 1);
  }
  // A tiny brightness fingerprint, to drop the same photo saved twice.
  const g = pixels(img, 9, 8);
  let print = "";
  if (g) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const at = (y * 9 + x) * 4, lum = (i: number) => g[i] * 3 + g[i + 1] * 6 + g[i + 2];
    print += lum(at) > lum(at + 4) ? "1" : "0";
  }
  return { clear: clear / (n * n), flat: Math.max(0, ...shades.values()) / (n * n), shades: shades.size, print };
}
const apart = (a: string, b: string) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };

/** A real photograph, big enough to show large. */
async function checkPhoto(src: string): Promise<(Photo & { print: string }) | null> {
  const img = await load(src);
  if (!img) return null;
  const w = img.naturalWidth, h = img.naturalHeight, ratio = w / h;
  if (w < 480 || h < 320 || ratio < 0.5 || ratio > 3.2) return null;
  const seen = look(img);
  if (!seen || seen.clear > 0.02 || seen.flat > 0.45 || seen.shades < 60) return null;
  return { src, w, h, print: seen.print };
}

/** Crop the empty margin, tell light artwork from dark, find its colour. */
async function checkLogo(src: string): Promise<{ logo: Logo; color: string } | null> {
  const img = await load(src);
  if (!img) return null;
  const nw = img.naturalWidth || 300, nh = img.naturalHeight || 150;
  if (nw < 40 || nh < 16) return null;
  const scale = Math.min(1, 900 / nw), w = Math.max(1, Math.round(nw * scale)), h = Math.max(1, Math.round(nh * scale));
  const seen = look(img), d = pixels(img, w, h);
  if (!seen || !d) return null;
  // No transparency and hundreds of shades: that is a photo, not a logo.
  if (seen.clear < 0.02 && seen.flat < 0.2) return null;
  const see = d[3] < 40 || d[(w - 1) * 4 + 3] < 40 || seen.clear > 0.1;
  const bg = [d[0], d[1], d[2]];
  const bgLight = (bg[0] * 3 + bg[1] * 6 + bg[2]) / 2550;
  // A mark on its own dark or coloured tile is kept whole.
  const tile = !see && bgLight < 0.9;
  let x0 = w, y0 = h, x1 = -1, y1 = -1, light = 0, count = 0;
  const hues = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i + 3] < 60 || (!see && !tile && near(d, i, bg))) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    count++;
    light += (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 2550;
    const hex = toHex(d[i], d[i + 1], d[i + 2]);
    if (d[i + 3] > 200 && vivid(hex)) {
      const k = Math.round(hsl(hex)[0] / 20) % 18, had = hues.get(k) || { n: 0, r: 0, g: 0, b: 0 };
      had.n++; had.r += d[i]; had.g += d[i + 1]; had.b += d[i + 2];
      hues.set(k, had);
    }
  }
  if (count < 40 || x1 - x0 < 12 || y1 - y0 < 8) return null;
  const top = [...hues.values()].sort((a, b) => b.n - a.n)[0];
  const color = top && top.n > count * 0.06 ? toHex(top.r / top.n, top.g / top.n, top.b / top.n) : "";
  let out = src;
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  if (!tile && cw * ch < w * h * 0.86) {
    try {
      const c = document.createElement("canvas");
      c.width = cw; c.height = ch;
      c.getContext("2d")!.drawImage(img, x0 / scale, y0 / scale, cw / scale, ch / scale, 0, 0, cw, ch);
      out = c.toDataURL("image/png");
    } catch { /* keep the original */ }
  }
  return { logo: { src: out, tone: see && light / count > 0.8 ? "light" : "dark" }, color: color && vivid(color) ? color : "" };
}

/** Best cover first: wide, sharp and landscape. The rest keep their order. */
function coverFirst(list: Photo[]): Photo[] {
  const at = list.findIndex((p) => p.w >= 1100 && p.w / p.h >= 1.25);
  const pick = at >= 0 ? at : list.reduce((best, p, i) => (p.w * Math.min(p.w / p.h, 1.6) > list[best].w * Math.min(list[best].w / list[best].h, 1.6) ? i : best), 0);
  return list.length ? [list[pick], ...list.filter((_, i) => i !== pick)] : list;
}

// ── The import ─────────────────────────────────────────────────────────────

async function ask(path: string, body: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(32000) });
  } catch { throw new SiteImportError("unreachable"); }
  const data = await res.json().catch(() => null);
  if (!data?.ok) throw new SiteImportError(["address", "social", "limit"].includes(data?.code) ? data.code : "unreachable");
  return data;
}
// DOMParser documents are inert: no scripts run and no images load.
const parse = (url: string, html: string): Page => ({ url, doc: new DOMParser().parseFromString(html, "text/html") });
const MAX_PHOTOS = 9;

export async function importSite(address: string, lang: Locale, onStep: (step: Step, detail: { count?: number; src?: string; facts?: SiteFacts; colors?: string[] }) => void): Promise<SiteKit> {
  const first = await ask("/api/preview/site", { url: address });
  const ticket: string = first.ticket;
  let home = parse(first.url, first.html);
  onStep("open", {});

  const more = async (urls: string[]) => (urls.length ? ((await ask("/api/preview/more", { ticket, urls }).catch(() => ({ pages: [] }))).pages as { url: string; css: boolean; text: string }[]) : []);
  const twin = otherLanguage(home, lang);
  if (twin) {
    const [page] = await more([twin]);
    if (page && !page.css) home = parse(page.url, page.text);
  }
  const extra = await more(pagesToRead(home));
  const pages = [home, ...extra.filter((p) => !p.css).map((p) => parse(p.url, p.text))];
  const facts = readSite(pages, extra.filter((p) => p.css).map((p) => p.text), lang);
  onStep("read", { count: pages.length, facts });

  const via = (u: string) => `/api/preview/image?t=${ticket}&u=${encodeURIComponent(u)}`;
  const findLogo = async () => {
    for (const u of facts.logos) {
      const got = await checkLogo(via(u));
      if (got) { onStep("logo", { src: got.logo.src }); return got; }
    }
    return null;
  };
  const findPhotos = async () => {
    const good: ((Photo & { print: string }) | undefined)[] = [];
    const count = () => good.filter(Boolean).length;
    const queue = facts.photos.map((u, i) => [u, i] as const);
    const until = Date.now() + 12000;
    const worker = async () => {
      for (let job = queue.shift(); job && count() < MAX_PHOTOS && Date.now() < until; job = queue.shift()) {
        const p = await checkPhoto(via(job[0]));
        if (!p || count() >= MAX_PHOTOS || good.some((g) => g && apart(g.print, p.print) < 7)) continue;
        good[job[1]] = p;
        onStep("photo", { src: p.src, count: count() });
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    return coverFirst(good.filter((p): p is Photo & { print: string } => !!p).map(({ src, w, h }) => ({ src, w, h })));
  };
  const [found, photos] = await Promise.all([findLogo(), findPhotos()]);

  // The logo decides the brand colour; their styles confirm the exact shade.
  const css = facts.colors.filter(vivid);
  const lead = found?.color ? css.find((c) => hueGap(c, found.color) < 12) || found.color : css[0];
  const colors = lead ? [lead, ...css.filter((c) => hueGap(c, lead) > 22)].slice(0, 3) : [];
  onStep("colors", { colors });
  onStep("done", { count: photos.length });
  return { facts, logo: found?.logo || null, photos, colors };
}

// ── Files the visitor adds by hand (nothing leaves the browser) ────────────

export async function addedPhotos(files: File[]): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const f of files.slice(0, 12)) {
    if (!f.type.startsWith("image/")) continue;
    const src = URL.createObjectURL(f), img = await load(src);
    if (img && img.naturalWidth >= 300) out.push({ src, w: img.naturalWidth, h: img.naturalHeight });
    else URL.revokeObjectURL(src);
  }
  return coverFirst(out);
}
export async function addedLogo(file: File): Promise<{ logo: Logo; color: string } | null> {
  const src = URL.createObjectURL(file);
  // Even a logo we can't analyse is still their logo: show it as it is.
  return (await checkLogo(src)) || ((await load(src)) ? { logo: { src, tone: "dark" }, color: "" } : null);
}
