// The instant preview puts a real business's name on generated copy, so the
// copy must never state a fact the visitor did not type.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { demos } from '../src/lib/demos';
import { demoTrade, previewTrades } from '../src/lib/preview-content';
import { trades } from '../src/lib/trades';

test('every trade page has a preview, with its photos and both languages', () => {
  const ids = previewTrades.map((t) => t.id);
  assert.deepEqual(ids, [...trades.map((t) => t.id), 'other']);
  for (const t of previewTrades) {
    for (const photo of t.photos) assert.ok(existsSync(`public/preview/${photo}.webp`), photo);
    assert.match(t.color, /^#[0-9a-f]{6}$/);
    for (const c of [t.copy.en, t.copy.fr]) assert.equal(c.services.length, 4, t.id);
  }
  for (const [demo, trade] of Object.entries(demoTrade)) {
    assert.ok(demos.some((d) => d.id === demo), demo);
    assert.ok(ids.includes(trade), trade);
  }
});

test('the preview copy claims nothing about the business', () => {
  for (const t of previewTrades) {
    for (const [lang, c] of Object.entries(t.copy)) {
      const text = [c.headline, c.sub, ...c.services.flat()].join(' ');
      assert.doesNotMatch(text, /\d/, `${t.id} ${lang}: no numbers (years, ratings, prices, times)`);
      assert.doesNotMatch(text, /licen[sc]ed|insured|certified|award|best|guarantee|licenci|assuré|certifié|meilleur|garanti/i, `${t.id} ${lang}`);
    }
  }
});

test('the preview frame writes text only, checks who is talking, and stays private', () => {
  const frame = readFileSync('src/pages/preview-frame/index.astro', 'utf-8');
  assert.equal(/innerHTML|insertAdjacentHTML|document\.write/.test(frame), false, 'no HTML is built from what visitors type');
  assert.ok(frame.includes('e.origin !== location.origin'), 'messages from other sites are ignored');
  assert.ok(frame.includes('noindex, nofollow'), 'never indexed');
  assert.ok(frame.includes('window.top === window'), 'cannot be opened as a standalone site');
});
