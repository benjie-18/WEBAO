import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { demos } from "../src/lib/demos";

for (const locale of ["en", "fr"]) {
  const page = (slug: string) => readFileSync(
    `src/pages/${locale === "fr" ? "fr/" : ""}demos/${slug}.astro`, "utf8",
  );

  test(`${locale} demo phone links dial the number printed on each link`, () => {
    let checked = 0;
    for (const { id } of demos) {
      for (const [, number, body] of page(id).matchAll(/<a\b[^>]*href="tel:([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
        const digits = body.replace(/<[^>]*>/g, "").replace(/\D/g, "");
        if (digits.length < 10) continue;
        assert.equal(number.replace(/\D/g, "").slice(-10), digits.slice(-10), id);
        checked++;
      }
    }
    assert.ok(checked > 10);
  });

  test(`${locale} weekly market board and contractor home links have named destinations`, () => {
    assert.match(page("verte"), /id="harvest"/);
    assert.match(page("chantier-brut"), /id="top"/);
    assert.doesNotMatch(page("chantier-brut"), /href="#"/);
  });

  test(`${locale} simulated storm and booking avoid live emergency and intake prompts`, () => {
    assert.match(page("toitures-tempete"), /<span>Simulation ·/);
    assert.doesNotMatch(page("toitures-tempete"), /role="alert"|In a real emergency|urgence réelle/i);
    assert.doesNotMatch(page("sora"), /autocomplete="(?:tel|name)"/);
  });
}

test("standalone demo forms cannot navigate or transmit data through native submission", () => {
  const head = readFileSync("src/components/demos/DemoSeo.astro", "utf8");
  assert.match(head, /http-equiv="Content-Security-Policy" content="form-action 'none'"/);
});
