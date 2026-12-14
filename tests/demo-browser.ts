// Run against the build only. Intercept all traffic so CI never sends demo
// form input or needs live Cloudflare bindings, production images or fonts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { chromium, type Page } from "playwright";
import { demos, publicDemos } from "../src/lib/demos";
import { demoPath } from "../src/lib/demo-path";
import { locales, localizedPaths } from "../src/lib/i18n/config";

const root = resolve("dist/client");
const origin = "https://preview.invalid";
const fixture = Buffer.from(readFileSync("tests/fixtures/image.jpg.b64", "utf8"), "base64");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({ reducedMotion: "reduce", serviceWorkers: "block" });
const failures: string[] = [];
await context.route("**/*", async route => {
  const request = route.request();
  const url = new URL(request.url());
  if (request.method() !== "GET") return route.abort();
  if (request.resourceType() === "image") {
    return route.fulfill({ contentType: "image/jpeg", body: fixture });
  }
  if (url.origin !== origin) return route.abort();
  if (request.resourceType() === "document" && !url.pathname.endsWith("/")) url.pathname += "/";
  const file = resolve(root, "." + url.pathname + (url.pathname.endsWith("/") ? "index.html" : ""));
  if (!file.startsWith(root + sep)) return route.abort();
  try {
    await route.fulfill({ path: file });
  } catch {
    await route.fulfill({ status: 404, body: "Missing build asset" });
  }
});

async function checkDemo(page: Page, path: string, id: string) {
  const response = await page.goto(origin + path + "/");
  assert.equal(response?.status(), 200, path);
  const errors = await page.evaluate(() => {
    const issues: string[] = [];
    for (const a of document.links) {
      const href = a.getAttribute("href") || "";
      if (href.startsWith("#") && href.length > 1 && !document.getElementById(decodeURIComponent(href.slice(1)))) {
        issues.push("missing " + href);
      }
      if (href.startsWith("tel:")) {
        const digits = a.textContent?.replace(/\D/g, "") ?? "";
        if (digits.length >= 10 && !href.replace(/\D/g, "").endsWith(digits.slice(-10))) issues.push("phone " + href);
      }
    }
    for (const image of document.images) {
      if (image.src.startsWith(location.origin + "/demos/") && !new URL(image.src).searchParams.has("v")) {
        issues.push("unversioned " + image.src);
      }
    }
    return issues;
  });
  failures.push(...errors.map(error => path + " " + error));
  const locale = path.startsWith("/fr/") ? "fr" : "en";
  assert.equal((await page.locator("html").getAttribute("lang"))?.split("-")[0], locale);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), "https://webao.ca" + path + "/");
  for (const lang of locales) {
    assert.equal(await page.locator(`link[hreflang="${lang}"]`).getAttribute("href"), "https://webao.ca" + demoPath(id, lang) + "/");
  }
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  assert.equal(robots?.includes("noindex"), !publicDemos.some(d => d.id === id));
  const exit = page.locator(".demo-exit");
  assert.ok(await exit.isVisible(), "missing standalone return link");
  if (id === "prism") {
    await page.click("#gate-skip");
    await page.waitForSelector("#gate", { state: "hidden" });
  }
  for (const [width, height] of [[320, 844], [390, 844], [768, 844], [1440, 900], [568, 320], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const problems = await page.evaluate(() => {
      const issues: string[] = [];
      const actual = document.documentElement.scrollWidth;
      if (actual > innerWidth) issues.push("document width " + actual);
      for (const el of document.querySelectorAll<HTMLElement>("a, button")) {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const style = getComputedStyle(el);
        if (style.color === style.backgroundColor && el.innerText.trim()) issues.push("invisible " + el.innerText);
        const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        if (!el.matches(".demo-exit") && target?.closest(".demo-exit")) issues.push("covered by exit " + el.innerText);
        if (el.matches(".pr-navbtn, .brm-rail a") && !el.contains(target)) issues.push("obscured " + el.innerText);
      }
      return issues;
    });
    if (problems.length) failures.push(path + " at " + width + "px: " + problems.join(", "));
    if (width !== 390) continue;
    const menu = page.locator('button[aria-controls*="menu"]:visible, button[aria-controls*="nav"]:visible').first();
    if (await menu.isVisible()) {
      await menu.focus();
      await page.keyboard.press("Enter");
      assert.equal(await menu.getAttribute("aria-expanded"), "true");
      await page.keyboard.press("Escape");
      assert.equal(await menu.getAttribute("aria-expanded"), "false");
      assert.ok(await menu.evaluate(el => el === document.activeElement));
    }
    if (id === "noctua") {
      for (const session of ["walk", "optics", "photo", "vigil"]) {
        const button = page.locator(`[data-sess="${session}"]`);
        await button.click();
        assert.equal(await button.getAttribute("aria-pressed"), "true");
        assert.equal(await page.inputValue("#nt-session"), session);
      }
    }
    if (id === "sora") {
      await page.locator(".sr-daytab").nth(1).click();
      await page.getByText("10:00", { exact: true }).first().click();
      await page.click(".sr-bookform button");
      assert.ok(await page.locator(".sr-bookform select:invalid").count());
      await page.selectOption(".sr-bookform select", { index: 1 });
      await page.click(".sr-bookform button");
      assert.match(await page.innerText("#sr-picked"), /10:00/);
      assert.match(await page.innerText(".sr-book-note"), /Simulation/);
    }
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
    const violations = await page.evaluate(async () => {
      const axe = (window as unknown as { axe: typeof import("axe-core") }).axe;
      const results = await axe.run({ runOnly: { type: "tag", values: [
        "wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa",
      ] } });
      return results.violations.map(v => ({
        rule: v.id, count: v.nodes.length, first: v.nodes[0].target.join(" "),
      }));
    });
    for (const v of violations) {
      const issue = path + " " + v.rule + " (" + v.count + ") " + v.first;
      failures.push(issue);
    }
  }
}

async function checkGallery(page: Page, path: string) {
  await page.goto(origin + path + "/");
  assert.deepEqual((await page.locator("[data-quicklook-open]").evaluateAll(
    elements => elements.map(el => el.getAttribute("data-quicklook-open")),
  )).sort(), publicDemos.map(d => d.id).sort());
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: typeof import("axe-core") }).axe;
    const result = await axe.run({ include: [".demos-hero", "#demo-grid"] }, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return result.violations.map(v => [v.id, v.nodes[0].target]);
  });
  assert.deepEqual(violations, []);
  await page.fill("#search", "Leduc");
  const trigger = page.locator("[data-quicklook-open=leduc]");
  await trigger.click();
  const frame = page.frameLocator("[data-quicklook-iframe]");
  await frame.locator("h1").first().click();
  assert.ok(await frame.locator(".demo-exit").isHidden());
  await page.keyboard.press("Escape");
  await page.locator("[data-quicklook]").waitFor({ state: "hidden" });
  assert.ok(await trigger.evaluate(el => el === document.activeElement), "lost preview focus");
  assert.equal(await page.inputValue("#search"), "Leduc");
}

async function checkComparison(page: Page, locale: typeof locales[number]) {
  const paths = localizedPaths[locale];
  const home = origin + paths.home;
  const gallery = origin + paths.demos + "/";
  await page.goto(home);
  await page.evaluate(() => localStorage.removeItem("webao_shortlist_v1"));
  const shortcut = async (task: string) => {
    await page.goto(home);
    const link = page.locator(`.task-links a[href$="task=${task}"]`);
    await link.click();
    await page.waitForURL(gallery + "?task=" + task);
    await page.waitForSelector(`[data-task-filter="${task}"][aria-pressed=true]`, { state: "attached" });
    assert.equal(await page.locator(`.demo-card-wrap:not([data-task="${task}"]):visible`).count(), 0);
  };
  await shortcut("call");
  await page.selectOption("#style-filter", "elegant");
  await page.selectOption("#trade-filter", "plumbing");
  await page.fill("#search", "Leduc");
  await page.waitForURL(u => u.searchParams.get("q") === "Leduc");
  const url = new URL(page.url());
  assert.deepEqual(Object.fromEntries(url.searchParams), { task: "call", style: "elegant", trade: "plumbing", q: "Leduc" });
  const otherLang = locale === "fr" ? "en" : "fr";
  const switcher = page.locator(`.lang-switcher [data-lang="${otherLang}"]`).first();
  assert.equal(new URL(await switcher.evaluate(a => (a as HTMLAnchorElement).href)).search, url.search);
  await page.reload();
  assert.equal(await page.inputValue("#search"), "Leduc");
  assert.equal(await page.locator(".demo-card-wrap:visible").count(), 1);
  await page.click("[data-shortlist-toggle=leduc]");
  await shortcut("quote");
  await page.click("[data-shortlist-toggle=boreal]");
  await page.click("[data-reset]");
  await page.click("[data-favorites-only]");
  assert.equal(await page.locator(".demo-card-wrap:visible").count(), 2);
  await page.fill("#search", "missing-demo");
  await page.click("#clear");
  assert.equal(await page.locator(".demo-card-wrap:visible").count(), publicDemos.length);
  if (locale === "fr") await page.selectOption("#task-filter", "book");
  else await page.click("[data-task-filter=book]");
  await page.click("[data-shortlist-toggle=sora]");
  await page.click("[data-compare]");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.locator("#compare").evaluate(el => el.scrollWidth <= el.clientWidth), "comparison overflow");
  }
  await page.setViewportSize({ width: locale === "fr" ? 390 : 1440, height: 844 });
  await page.click("[data-remove=sora]");
  await page.keyboard.press("Escape");
  await page.click("[data-compare]");
  const visibleChoices = page.locator("#compare [data-choice]:visible");
  assert.equal(await visibleChoices.count(), 2);
  await page.keyboard.press("Escape");
  await page.reload();
  await page.click("[data-compare]");
  assert.equal(await visibleChoices.count(), 2);
  await page.click("[data-choice=boreal] .choose");
  await page.waitForURL(origin + paths.start + "/?demo=boreal");
  await page.waitForSelector("[data-primary-demo]");
  assert.equal(new URL(await switcher.evaluate(a => (a as HTMLAnchorElement).href)).searchParams.get("demo"), "boreal");
  assert.equal(await page.innerText("[data-primary-demo] span"), "Déménagement Boréal");
  assert.equal(await page.textContent("[data-start-shortlist-names]"), "Plomberie Leduc, Déménagement Boréal");
}

const queue = locales.flatMap(locale => [
  { path: localizedPaths[locale].demos, id: "" },
  ...demos.map(({ id }) => ({ path: demoPath(id, locale), id })),
]);
async function consume() {
  while (queue.length) {
    const item = queue.shift()!;
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => failures.push(item.path + " " + error.message));
    try {
      if (item.id) await checkDemo(page, item.path, item.id);
      else await checkGallery(page, item.path);
    } catch (error) {
      failures.push(item.path + " " + String(error));
    } finally {
      await page.close();
    }
  }
}
try {
  await Promise.all(Array.from({ length: 4 }, consume));
  for (const locale of locales) {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => failures.push(locale + " " + error.message));
    await page.setViewportSize(locale === "fr" ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await checkComparison(page, locale);
    await page.close();
  }
} finally {
  await browser.close();
}
console.log("Checked", demos.length * locales.length, "demo routes at six viewport sizes and both galleries.");
if (failures.length) {
  console.error("Blocking failures:\n" + failures.sort().join("\n"));
  process.exitCode = 1;
}
