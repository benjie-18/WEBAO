// Content model: the demo catalog, the pricing-plan structure and the
// footnote cross-references must agree with each other and with the
// dictionaries they are rendered from.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { demos, liveDemoIds } from '../src/lib/demos';
import { HIDDEN_DEMOS } from '../src/lib/demo-seo';
import en from '../src/lib/i18n/en';
import fr from '../src/lib/i18n/fr';
import { cartProducts } from '../src/lib/cart-catalog';
import {
  bundleOrder,
  bundles,
  compatibility,
  featuredAddonOrder,
  plans,
  remainingAddonOrder,
  termSections,
} from '../src/lib/pricing';

const read = (path: string) => readFileSync(path, 'utf8');

const validCategories = new Set([
  'Trades', 'Restaurant', 'Automotive', 'Health', 'Creative', 'Retail', 'Wellness',
  'Hospitality', 'Landscaping', 'Technology', 'Fashion', 'Music', 'Finance', 'Gaming',
  'Design', 'Beauty',
]);
const validTrades = new Set(['plumbing', 'electrical', 'hvac', 'roofing', 'renovation']);

const noteNumbers = (values: Array<number | undefined>) =>
  values.filter((value): value is number => typeof value === 'number' && value > 0);

test('the demo catalog entries are well-formed and unique', () => {
  assert.ok(demos.length >= 40, `${demos.length} demos`);
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const demo of demos) {
    assert.match(demo.id, /^[a-z0-9-]+$/, demo.id);
    assert.equal(ids.has(demo.id), false, `duplicate id ${demo.id}`);
    ids.add(demo.id);
    assert.equal(names.has(demo.name), false, `duplicate name ${demo.name}`);
    names.add(demo.name);
    assert.match(demo.accent, /^#[0-9a-fA-F]{6}$/, `${demo.id} accent`);
    for (const field of ['name', 'city', 'tone', 'palette', 'description'] as const) {
      assert.equal(typeof demo[field], 'string', `${demo.id}.${field}`);
      assert.notEqual(demo[field].trim(), '', `${demo.id}.${field}`);
    }
    assert.ok(validCategories.has(demo.category), `${demo.id} category ${demo.category}`);
    if (demo.trade !== undefined) assert.ok(validTrades.has(demo.trade), `${demo.id} trade ${demo.trade}`);
    assert.ok(Array.isArray(demo.pages) && demo.pages.length > 0, `${demo.id} has sub-pages`);
    assert.equal(new Set(demo.pages).size, demo.pages!.length, `${demo.id} pages are unique`);
  }
});

test('every visible demo is live, so the catalog links each card to its microsite', () => {
  // The catalog has no unpublished-demo fallback: every visible card links
  // straight to its demo page. If a demo is ever added without a published
  // page, this fails instead of the card silently linking nowhere.
  for (const demo of demos) {
    if (HIDDEN_DEMOS.has(demo.id)) continue;
    assert.ok(liveDemoIds.has(demo.id), `${demo.id} is visible but not live`);
  }
  const page = read('src/components/pages/DemosPage.astro');
  assert.equal(page.includes('toast'), false, 'no unpublished-demo toast remains');
  assert.equal(page.includes('data-demo-tone'), false, 'no toast-only data attribute remains');
});

test('the demo count reads singular for one result', () => {
  // A filtered catalog with one match used to print "1 demos" / "1 DÉMOS":
  // the count template had no singular form (live-verified on /fr/demos,
  // "musique" and "beauté" both showed "1 DÉMOS").
  for (const [locale, dict, singular] of [
    ['en', en, '{count} demo'],
    ['fr', fr, '{count} démo'],
  ] as const) {
    assert.equal(dict.demos.searchCountOne, singular, `${locale} singular count template`);
    assert.notEqual(dict.demos.searchCountOne, dict.demos.searchCount, `${locale} singular differs from plural`);
    assert.match(dict.demos.searchCountOne, /\{count\}/, `${locale} singular template keeps the placeholder`);
  }
  const page = read('src/components/pages/DemosPage.astro');
  assert.ok(page.includes('data-search-count-one-template'), 'the singular template reaches the page script');
  assert.ok(
    page.includes('visible === 1 ? countOneTemplate : countTemplate'),
    'filtering picks the singular template for one visible card',
  );
  assert.ok(
    page.includes('visibleDemos.length === 1 ? t.demos.searchCountOne : t.demos.searchCount'),
    'the server render picks the singular template for one demo',
  );
});

test('every demo has an English and a French page on disk', () => {
  for (const demo of demos) {
    for (const path of [`src/pages/demos/${demo.id}.astro`, `src/pages/fr/demos/${demo.id}.astro`]) {
      assert.equal(existsSync(path), true, `missing ${path}`);
    }
  }
});

test('the catalog page hides the same demo the sitemap excludes', () => {
  const page = read('src/components/pages/DemosPage.astro');
  const hidden = /hiddenDemos\s*=\s*new Set\(\[([^\]]*)\]\)/.exec(page)?.[1] ?? '';
  assert.match(hidden, /"boba-club"/, 'DemosPage hides boba-club');
  const sitemap = read('src/pages/sitemap.xml.ts');
  const sitemapHidden = /hiddenDemos\s*=\s*new Set\(\[([^\]]*)\]\)/.exec(sitemap)?.[1] ?? '';
  assert.match(sitemapHidden, /"boba-club"/, 'sitemap hides boba-club');
  const setOf = (source: string) => new Set(source.match(/"[a-z0-9-]+"/g)?.map((token) => token.replace(/"/g, '')) ?? []);
  assert.deepEqual([...setOf(hidden)].sort(), [...setOf(sitemapHidden)].sort(), 'both files hide the same demos');
  // The demo SEO helpers hide the same demo, so its page stays noindex.
  const demoSeo = read('src/lib/demo-seo.ts');
  const seoHidden = /HIDDEN_DEMOS[^=]*=\s*new Set\(\[([^\]]*)\]\)/.exec(demoSeo)?.[1] ?? '';
  assert.deepEqual([...setOf(seoHidden)].sort(), [...setOf(hidden)].sort(), 'demo-seo hides the same demos');
});

test('the plan definitions match the dictionaries', () => {
  assert.deepEqual(plans.map((plan) => plan.id), ['launch', 'grow', 'scale']);
  assert.deepEqual(plans.map((plan) => plan.inheritsFrom), [null, 'launch', 'grow']);
  for (const plan of plans) {
    for (const locale of [en, fr]) {
      const strings = locale.pricing.plans[plan.id];
      assert.equal(strings.features.length, plan.features.length, `${plan.id} feature count`);
      for (const feature of plan.features) {
        assert.equal(typeof strings.features[Number(feature.key.slice(1)) - 1], 'string', `${plan.id}.${feature.key}`);
      }
      if (plan.inheritsFrom) assert.notEqual(strings.inherits.trim(), '', `${plan.id}.inherits`);
      else assert.equal(strings.inherits, '', `${plan.id} inherits nothing`);
    }
  }
  // Plan names are brand nouns (same in both languages); descriptions are not.
  assert.equal(en.pricing.plans.launch.name, fr.pricing.plans.launch.name);
  assert.notEqual(en.pricing.plans.launch.desc, fr.pricing.plans.launch.desc);
});

test('the bundle and add-on catalogs line up with the dictionaries', () => {
  assert.deepEqual(bundles.map((bundle) => bundle.id), [...bundleOrder]);
  for (const bundle of bundles) {
    for (const locale of [en, fr]) {
      const strings = locale.pricing.bundles[bundle.id];
      assert.equal(strings.includes.length, bundle.includes.length, `${bundle.id} includes`);
    }
  }

  const addonIds = [...featuredAddonOrder, ...remainingAddonOrder];
  assert.equal(new Set(addonIds).size, addonIds.length, 'no duplicate add-ons');
  for (const locale of [en, fr]) {
    assert.deepEqual(Object.keys(locale.pricing.addons.items).sort(), [...addonIds].sort(), 'add-on ids');
  }
  assert.deepEqual(featuredAddonOrder, ['localseo', 'booking', 'review', 'ecommerce']);

  const compatKeys = compatibility.map((row) => row.key);
  assert.equal(new Set(compatKeys).size, compatKeys.length, 'no duplicate compatibility rows');
  for (const locale of [en, fr]) {
    assert.deepEqual(Object.keys(locale.pricing.compare.compatRows).sort(), [...compatKeys].sort());
  }
  for (const row of compatibility) {
    for (const tier of ['launch', 'grow', 'scale'] as const) {
      assert.ok(['I', 'A', 'N'].includes(row[tier]), `${row.key}.${tier}`);
    }
  }
  for (const key of [...addonIds, 'leadpack']) {
    assert.ok(compatKeys.includes(key), `${key} has a compatibility row`);
  }
});

test('every footnote reference resolves to a terms note in both languages', () => {
  const referenced = noteNumbers([
    ...plans.flatMap((plan) => plan.features.map((feature) => feature.note)),
    ...bundles.map((bundle) => bundle.note),
    ...compatibility.map((row) => row.note),
    ...Object.values(en.pricing.plans).flatMap((plan) => (typeof plan === 'object' && plan && 'priceNote' in plan ? [plan.priceNote as number] : [])),
  ]);
  assert.ok(referenced.length > 10, `${referenced.length} references`);
  for (const note of referenced) {
    assert.ok(en.terms.notes[String(note)], `en note ${note}`);
    assert.ok(fr.terms.notes[String(note)], `fr note ${note}`);
  }

  const sectionNotes = termSections.flatMap((section) => [...section.notes]);
  assert.deepEqual(
    [...sectionNotes].sort((a, b) => a - b),
    Array.from({ length: 35 }, (_, i) => i + 1),
    'the six sections cover notes 1..35 exactly once',
  );
  for (const note of referenced) {
    assert.ok(sectionNotes.includes(note), `note ${note} belongs to a section`);
  }
});

test('terms notes have the same structure in both languages', () => {
  const noteIds = Object.keys(en.terms.notes).map(Number).sort((a, b) => a - b);
  assert.deepEqual(noteIds, Array.from({ length: 35 }, (_, i) => i + 1));
  assert.deepEqual(Object.keys(fr.terms.notes).map(Number).sort((a, b) => a - b), noteIds);
  for (const id of noteIds) {
    const english = en.terms.notes[String(id)];
    const french = fr.terms.notes[String(id)];
    assert.notEqual(english.title.trim(), '', `note ${id} title`);
    assert.notEqual(french.title.trim(), '', `note ${id} titre`);
    assert.equal(french.blocks.length, english.blocks.length, `note ${id} blocks`);
    for (let i = 0; i < english.blocks.length; i++) {
      const a = english.blocks[i] as Record<string, unknown>;
      const b = french.blocks[i] as Record<string, unknown>;
      assert.equal(b.text !== undefined, a.text !== undefined, `note ${id} block ${i} text`);
      assert.equal(b.items !== undefined, a.items !== undefined, `note ${id} block ${i} items`);
    }
  }
});

test('the terms page anchors match the NoteRef link format', () => {
  const termsPage = read('src/components/pages/TermsPage.astro');
  const noteRef = read('src/components/NoteRef.astro');
  assert.match(termsPage, /id=\{`note-\$\{note\.n\}`\}/, 'the terms page renders note-N anchors');
  assert.match(noteRef, /#note-\$\{note\}/, 'NoteRef links to #note-N');
  assert.match(noteRef, /\/fr\/conditions/, 'French notes link to the French terms page');
  assert.match(termsPage, /terms\.notes/, 'the terms page reads the shared note dictionary');
});

test('the terms search message templates sit before the search script', () => {
  // The search script queries these spans at init; on a direct page load it
  // runs while the page is still parsing, so spans below the script are
  // null and the result count, prev/next navigation and screen-reader
  // announcements break (filtering still works, which hides the bug).
  const termsPage = read('src/components/pages/TermsPage.astro');
  const scriptAt = termsPage.indexOf('<script data-astro-rerun>');
  assert.ok(scriptAt > 0, 'the terms page has a rerun search script');
  for (const attr of ['data-search-msg-count', 'data-search-msg-count-pl', 'data-search-msg-announced', 'data-search-msg-announced-one', 'data-search-msg-none']) {
    const at = termsPage.indexOf(attr);
    assert.ok(at > 0, `${attr} template exists`);
    assert.ok(at < scriptAt, `${attr} template sits before the search script`);
  }
});

test('the support form validates like the contact form', () => {
  // Same three guards the contact page has: a real email regex (not a bare
  // '@' check), an in-flight guard against double submits, and focus to the
  // first invalid field. The category select also starts on an empty
  // placeholder instead of silently defaulting to Billing.
  const supportPage = read('src/components/pages/SupportPage.astro');
  assert.ok(supportPage.includes('EMAIL_RE.test(email)'), 'the support form uses the shared email regex');
  assert.equal(supportPage.includes("email.includes('@')"), false, 'the support form does not use a bare @ check');
  assert.ok(supportPage.includes("dataset.sending === '1'"), 'the support form has an in-flight guard');
  assert.ok(supportPage.includes('firstInvalid'), 'the support form focuses the first invalid field');
  assert.ok(supportPage.includes('<option value="" disabled selected>'), 'the category select starts on an empty placeholder');
  assert.notEqual(en.support.form.categoryPlaceholder.trim(), '', 'the category placeholder exists in English');
  assert.notEqual(fr.support.form.categoryPlaceholder.trim(), '', 'the category placeholder exists in French');
  assert.notEqual(en.support.form.categoryPlaceholder, fr.support.form.categoryPlaceholder, 'the category placeholder is translated');
  // Live-verified 2026-11-18: an empty submit moved focus to the name
  // field but left every field with a grey border and no aria-invalid, so
  // neither a sighted visitor nor a screen reader could tell which fields
  // had failed. The support form marks its failed fields like the contact
  // and start pages do, and clears the mark once a field is fixed.
  assert.ok(supportPage.includes("setAttribute('aria-invalid'"), 'the support form sets aria-invalid on its fields');
  assert.ok(supportPage.includes("classList.toggle('input-error'"), 'the support form marks failed fields with the error class');
  assert.ok(supportPage.includes('input.input-error'), 'the support form has a red-border rule for marked fields');
  assert.ok(supportPage.includes('select.input-error'), 'the red-border rule covers the category select too');
  assert.ok(supportPage.includes("classList.contains('input-error')"), 'the support form clears the mark once a field is fixed');
  // Live-verified 2026-11-30: an empty submit showed no error text under
  // any field, only one generic message naming every possible failure —
  // it still said "tick the checkbox" after the box was ticked. Each
  // failed field now carries its own message, linked to the field, and
  // the status line only says to check the highlighted fields. The
  // consent checkbox gets its own error too: it was never marked before.
  for (const field of ['name', 'email', 'category', 'subject', 'message', 'consent']) {
    assert.ok(supportPage.includes(`data-error="${field}"`), `the support form has a per-field error slot for ${field}`);
  }
  for (const attr of ['data-err-name', 'data-err-email', 'data-err-email-format', 'data-err-category', 'data-err-subject', 'data-err-message', 'data-err-consent']) {
    assert.ok(supportPage.includes(attr), `the support form carries ${attr} for its per-field messages`);
  }
  assert.ok(supportPage.includes('aria-describedby'), 'the field errors are linked to their fields');
  assert.ok(supportPage.includes("setFieldError('consent'"), 'the consent checkbox gets its own error');
  assert.ok(supportPage.includes('.check-row input.input-error'), 'the consent checkbox gets a visible error mark');
  assert.equal(en.support.form.validationError, 'Please check the highlighted fields above.', 'the English summary names no specific field');
  assert.equal(fr.support.form.validationError, 'Veuillez vérifier les champs surlignés ci-dessus.', 'the French summary names no specific field');
  for (const key of ['errName', 'errEmail', 'errEmailFormat', 'errCategory', 'errSubject', 'errMessage', 'errConsent'] as const) {
    assert.notEqual(en.support.form[key].trim(), '', `the English ${key} error exists`);
    assert.notEqual(fr.support.form[key].trim(), '', `the French ${key} error exists`);
    assert.notEqual(en.support.form[key], fr.support.form[key], `the ${key} error is translated`);
  }
});

test('the support add-ons add to the cart instead of linking away', () => {
  // Live-verified 2026-11-18: the "Add" button on every support add-on row
  // navigated to /pricing#addons instead of adding the item to the cart,
  // so a client had to leave the page and find the add-on again. The rows
  // now use the same CartButton as the pricing page, with prices derived
  // from the shared cart catalog, and the FAQ says so.
  const supportPage = read('src/components/pages/SupportPage.astro');
  assert.equal(supportPage.includes('pricing#addons'), false, 'no support add-on row links away to the pricing page');
  assert.ok(supportPage.includes('<CartButton'), 'the support add-on rows use the cart button');
  assert.ok(supportPage.includes('cartProducts'), 'the support add-on prices come from the shared cart catalog');
  assert.ok(supportPage.includes('type="addon"'), 'the support add-on buttons are add-on buttons');
  assert.match(en.support.faq.items[1].a, /list above/, 'the English add-on FAQ points at the list on this page');
  assert.match(fr.support.faq.items[1].a, /liste ci-dessus/, 'the French add-on FAQ points at the list on this page');
  // Live-verified 2026-12-12: the billing term is persisted site-wide, so
  // picking Yearly on /pricing made the support rows (priced "/mo", no
  // toggle on the page) add the yearly price, C$1,599.90/yr for the
  // C$159.99/mo Local SEO row. The support list now carries the same
  // billing toggle as the pricing page, and the FAQ names it.
  assert.ok(supportPage.includes('data-billing-toggle'), 'the support add-ons carry the billing toggle cart-ui syncs');
  assert.ok(supportPage.includes('data-billing-opt="month"'), 'the support add-ons carry the monthly billing option');
  assert.ok(supportPage.includes('data-billing-opt="year"'), 'the support add-ons carry the yearly billing option');
  assert.match(en.support.faq.items[1].a, /pick Yearly above/, 'the English add-on FAQ names the yearly toggle');
  assert.match(fr.support.faq.items[1].a, /Annuelle/, 'the French add-on FAQ names the yearly toggle');
  // Live-measured 2026-12-12 on /support: inputs 43px, select 41px,
  // consent row 16px, billing CTA 35px, FAQ links 12px, all under the
  // site's 44px minimum touch target.
  assert.match(supportPage, /input, select, textarea \{[^}]*min-height:44px/, 'the support form fields are 44px tall');
  assert.match(supportPage, /\.check-row \{[^}]*min-height:44px/, 'the consent row is 44px tall');
  assert.match(supportPage, /\.info-card \.btn \{ min-height:44px; \}/, 'the billing CTA is 44px tall');
  assert.match(supportPage, /\.faq-links a \{[^}]*min-height:44px/, 'the FAQ links are 44px tall');
  // The generic field rule must not stretch the 16px consent checkbox:
  // the row carries the touch target, the box stays 16px.
  assert.match(supportPage, /\.check-row input \{[^}]*min-height:16px/, 'the consent checkbox resets the field min-height');
  assert.match(supportPage, /min-height:44px; margin-top:2px/, 'the new-client link is 44px tall');
  // 2026-12-24: a successful send disables the focused submit button,
  // which drops keyboard focus to the page body; the confirmation takes
  // focus instead, like the contact form since 2026-12-22.
  assert.ok(supportPage.includes('id="support-form-status" role="status" aria-live="polite" tabindex="-1"'), 'the support status can take focus');
  assert.ok(supportPage.includes('status.focus()'), 'the support success lands focus on the confirmation');
  // The three "how support works" cards are h3s with no h2 above them,
  // so heading navigation jumps from the form h2 straight to card h3s.
  assert.ok(supportPage.includes('<h2 class="visually-hidden">{s.info.title}</h2>'), 'the info cards sit under an h2');
  assert.notEqual(en.support.info.title.trim(), '', 'the info heading exists in English');
  assert.notEqual(fr.support.info.title.trim(), '', 'the info heading exists in French');
  assert.notEqual(en.support.info.title, fr.support.info.title, 'the info heading is translated');
  // The FAQ names support@webao.ca as plain text; it renders as a
  // mailto link instead of copy-and-paste only.
  assert.ok(supportPage.includes('linkifyEmail(item.a)'), 'the support FAQ linkifies the address it names');
  assert.match(en.support.faq.items[0].a, /support@webao\.ca/, 'the English FAQ names the support address');
  assert.match(fr.support.faq.items[0].a, /support@webao\.ca/, 'the French FAQ names the support address');
});

test('the contact form marks the fields that failed, like the start page', () => {
  // Live-verified 2026-11-16: an empty submit moved focus to the name
  // field but left every field with a grey border and no aria-invalid, so
  // neither a sighted visitor nor a screen reader could tell which fields
  // had failed. The start page already marks its fields, so the contact
  // form mirrors it instead of inventing a second pattern.
  const contactPage = read('src/components/pages/ContactPage.astro');
  assert.ok(contactPage.includes("setAttribute('aria-invalid'"), 'the contact form sets aria-invalid on its fields');
  assert.ok(contactPage.includes("classList.toggle('input-error'"), 'the contact form marks failed fields with the error class');
  assert.ok(contactPage.includes('input.input-error'), 'the contact form has a red-border rule for marked fields');
  assert.ok(contactPage.includes("classList.contains('input-error')"), 'the contact form clears the mark once a field is fixed');
  // The start page's empty-cart error is announced, not just shown.
  const startPage = read('src/components/pages/StartPage.astro');
  assert.ok(
    startPage.includes('<p class="field-error mono sel-error" role="alert" data-start-selection-error hidden>'),
    'the selection error is announced to screen readers',
  );
  // Live-verified 2026-12-10: without data-astro-reload on the form,
  // Astro's ClientRouter intercepts the submit (its document-level
  // listener builds the GET URL and navigates) before start-ui's
  // delegated handler can validate, so an empty submit bounces to
  // /start/?name=&email=&business= with the errors wiped. The
  // 2026-11-16 removal of this attribute regressed the form; it is
  // load-bearing, not dead.
  assert.ok(startPage.includes('data-astro-reload'), 'the start form opts out of the ClientRouter submit hijack');
  // The start form's field errors are linked to their fields, like the
  // contact and support forms.
  const startUi = read('src/lib/start-ui.ts');
  for (const field of ['name', 'email', 'business']) {
    assert.ok(startPage.includes(`id="start-err-${field}"`), `the start form has an error slot id for ${field}`);
  }
  assert.ok(startUi.includes('aria-describedby'), 'the start form links its field errors to the fields');
  // The shortlist line carries `hidden` until a demo is shortlisted, but
  // its own rule sets display: flex, which beats [hidden] — live-verified
  // 2026-12-10, the "Your shortlisted demos:" line rendered with no names.
  assert.ok(
    startPage.includes('.start-shortlist[hidden]'),
    'the shortlist line stays hidden until a demo is shortlisted',
  );
});

test('the contact form names the field that failed, and the start page controls meet the 44px touch target', () => {
  // Live-verified 2026-11-28: an empty submit showed no error text under
  // any field, only one generic message naming every possible failure —
  // it still said "tick the checkbox" after the box was ticked. Each
  // failed field now carries its own message, linked to the field, and
  // the status line only says to check the highlighted fields. The
  // consent checkbox gets its own error too: it was never marked before.
  const contactPage = read('src/components/pages/ContactPage.astro');
  for (const field of ['name', 'email', 'message', 'consent']) {
    assert.ok(contactPage.includes(`data-error="${field}"`), `the contact form has a per-field error slot for ${field}`);
  }
  assert.ok(contactPage.includes('aria-describedby'), 'the field errors are linked to their fields');
  assert.ok(contactPage.includes("setFieldError('consent'"), 'the consent checkbox gets its own error');
  assert.ok(contactPage.includes('.check-row input.input-error'), 'the consent checkbox gets a visible error mark');
  assert.equal(en.contact.form.validationError, 'Please check the highlighted fields above.', 'the English summary names no specific field');
  assert.equal(fr.contact.form.validationError, 'Veuillez vérifier les champs surlignés ci-dessus.', 'the French summary names no specific field');
  assert.notEqual(en.contact.form.errName.trim(), '', 'the English name error exists');
  assert.notEqual(fr.contact.form.errName.trim(), '', 'the French name error exists');
  assert.notEqual(en.contact.form.errName, fr.contact.form.errName, 'the name error is translated');
  assert.notEqual(en.contact.form.errEmail.trim(), '', 'the English email error exists');
  assert.notEqual(fr.contact.form.errEmail.trim(), '', 'the French email error exists');
  assert.notEqual(en.contact.form.errEmail, fr.contact.form.errEmail, 'the email error is translated');
  assert.notEqual(en.contact.form.errEmailFormat.trim(), '', 'the English email-format error exists');
  assert.notEqual(fr.contact.form.errEmailFormat.trim(), '', 'the French email-format error exists');
  assert.notEqual(en.contact.form.errEmailFormat, fr.contact.form.errEmailFormat, 'the email-format error is translated');
  assert.notEqual(en.contact.form.errMessage.trim(), '', 'the English message error exists');
  assert.notEqual(fr.contact.form.errMessage.trim(), '', 'the French message error exists');
  assert.notEqual(en.contact.form.errMessage, fr.contact.form.errMessage, 'the message error is translated');
  assert.notEqual(en.contact.form.errConsent.trim(), '', 'the English consent error exists');
  assert.notEqual(fr.contact.form.errConsent.trim(), '', 'the French consent error exists');
  assert.notEqual(en.contact.form.errConsent, fr.contact.form.errConsent, 'the consent error is translated');
  // Live-measured 2026-11-28 on /start: the branch chips are 38px and
  // the billing toggle 40px, below the site's 44px minimum (plan rows are
  // 48px+, the submit button 45px). The chips keep their scoped rule;
  // the billing toggle now meets the minimum in the shared global rule
  // (the 2026-12-07 pricing batch), so the scoped override is gone.
  const startPage = read('src/components/pages/StartPage.astro');
  const chipBlock = /\.branch-chip \{[^}]*\}/.exec(startPage)?.[0] ?? '';
  assert.match(chipBlock, /min-height:\s*44px/, 'the branch chips are 44px tall');
  const css = read('src/styles/global.css');
  const billingBlock = /\.billing-opt \{[^}]*\}/.exec(css)?.[0] ?? '';
  assert.match(billingBlock, /min-height:\s*44px/, 'the start billing toggle is 44px tall');
  // On success the contact form disables its submit button and fields;
  // disabling the focused button drops keyboard focus to the page body,
  // so focus lands on the confirmation message instead.
  assert.ok(
    contactPage.includes('id="form-status" role="status" aria-live="polite" tabindex="-1"'),
    'the contact confirmation can take focus',
  );
  assert.ok(contactPage.includes('status.focus()'), 'the contact success path moves focus to the confirmation');
});

test('the hero opens on a trade demo and the intro lives only in the archive', () => {
  const home = read('src/components/pages/HomePage.astro');
  assert.ok(home.includes('<HeroPreview locale={locale} />'), 'the hero renders the live demo preview');
  assert.equal(home.includes('hero-stars'), false, 'the hero stars are gone');
  assert.ok(
    home.includes('<a href={paths.preview} class="btn btn--on-dark btn--lg">{t.nav.freeDesigns}</a>'),
    'the final CTA is one normal button',
  );
  assert.equal(home.includes('cta-statement-title'), false, 'the final CTA title is gone');
  assert.equal(home.includes('btn--crack'), false, 'the crack button is gone');
  // The old hero visual (browser-frame preview with floating cards) was
  // replaced by the live demo preview, but its parallax script, its CSS
  // and the intro-handoff wait survived: no element carries data-parallax
  // any more, so the mousemove loop only ever moved nulls, and the intro
  // is archived, so the wait could never fire.
  assert.equal(home.includes('data-parallax'), false, 'the hero parallax is gone');
  assert.equal(home.includes('wi-run'), false, 'the intro-handoff wait is gone');
  assert.equal(home.includes('wi-released'), false, 'no intro release class is waited on');
  assert.equal(home.includes('.hero-visual'), false, 'the old hero visual CSS is gone');
  assert.equal(home.includes('.visual-stack'), false, 'the old preview frame CSS is gone');
  assert.equal(home.includes('.float-card'), false, 'the old floating-card CSS is gone');
  assert.equal(home.includes('hero-visual-in'), false, 'the old hero visual keyframes are gone');
  // The craft collage label is localized, not hardcoded English on the FR page.
  assert.ok(home.includes('aria-label={t.home.craft.collageAlt}'), 'the craft collage label comes from i18n');
  const preview = read('src/components/home/HeroPreview.astro');
  assert.equal(preview.includes('Math.random'), false, 'the preview does not pick a random demo');
  assert.ok(preview.includes('const leadTrades = ["leduc"'), 'the preview opens on a plumber');
  // <html lang> is "fr-CA": a strict "fr" check showed English demos on /fr/.
  assert.ok(preview.includes('document.documentElement.lang.startsWith("fr")'), 'the French home shows French demos');
  // The hero text must paint with the HTML, not after a script or a font.
  assert.equal(/\.hero-(lead|actions)[^}]*opacity:\s*0/.test(home), false, 'the hero text is never hidden');
  assert.equal(home.includes('initHeroEntrance'), false, 'the hero does not wait for a script');
  assert.ok(preview.includes('liveDemoIds'), 'the preview draws from the live demos only');
  // Returning home via ClientRouter swaps in a fresh preview; without a
  // page-load re-init its Next/Mobile controls stay dead (live-verified).
  assert.ok(preview.includes('document.addEventListener("astro:page-load", initHeroPreview)'), 'the preview re-inits after client-side navigation');
  assert.ok(preview.includes('aria-live="polite"'), 'the preview announces the demo it switched to');
  assert.ok(preview.includes('min-height: 44px;\n    font-size: 13px;'), 'the preview build link meets the 44px touch target');
  const carousel = read('src/components/home/DemoCarousel.astro');
  assert.ok(carousel.includes('role="region" aria-label={heading}'), 'the focusable carousel region has a name');
  assert.ok(carousel.includes('min-height:44px'), 'the carousel browse button meets the 44px touch target');
  assert.equal(home.includes('trustStrip.join'), false, 'the trust strip does not duplicate its items as a label');
  // Intro archived, not live.
  assert.ok(existsSync('src/archive/intro-animation/IntroSequence.astro'), 'the archived intro component exists');
  assert.ok(existsSync('src/archive/intro-animation/README.md'), 'the archive explains how to restore it');
  assert.equal(existsSync('src/components/anim/IntroSequence.astro'), false, 'the live intro component is gone');
  assert.equal(existsSync('src/lib/intro/config.ts'), false, 'the live intro config is gone');
  assert.equal(existsSync('src/lib/intro/engine.ts'), false, 'the live intro engine is gone');
  assert.equal(existsSync('tests/intro-engine.test.ts'), false, 'the live intro test is gone');
  const indexEn = read('src/pages/index.astro');
  assert.equal(indexEn.includes('IntroSequence'), false, 'the EN home page no longer renders the intro');
  const indexFr = read('src/pages/fr/index.astro');
  assert.equal(indexFr.includes('IntroSequence'), false, 'the FR home page no longer renders the intro');
});

test('the header dropdown drops guides and website design, and the estimator starts from services', () => {
  const layout = read('src/layouts/BaseLayout.astro');
  assert.ok(layout.includes('data-mega-trigger'), 'the header has the Services dropdown trigger');
  assert.ok(layout.includes('data-mega-panel'), 'the header has the dropdown panel');
  assert.ok(layout.includes('data-mega-scrim'), 'the dropdown has a scrim');
  assert.ok(layout.includes('href={navLinks.portal}'), 'the client portal is in the header dropdown');
  assert.ok(layout.includes('href={navLinks.serviceHosting}'), 'hosting is in the dropdown');
  assert.ok(layout.includes('href={navLinks.serviceMontreal}'), 'Montreal is in the dropdown');
  const header = layout.split('<main id="main">')[0];
  assert.equal(header.includes('href={navLinks.serviceDesign}'), false, 'website design is out of the header');
  assert.equal(header.includes('href={navLinks.guideIndex}'), false, 'guides are out of the header');
  const panel = layout.split('id="mobile-panel"')[1].split('<main id="main">')[0];
  assert.ok(panel.includes('href={navLinks.portal}'), 'the mobile panel has the portal link');
  assert.equal(panel.includes('href={navLinks.serviceDesign}'), false, 'the mobile panel has no website design link');
  assert.equal(panel.includes('href={navLinks.guideIndex}'), false, 'the mobile panel has no guides link');
  const estimator = read('src/components/pricing/PlanEstimator.astro');
  assert.ok(estimator.includes('name="est-service"'), 'the quiz starts from the service');
  assert.ok(estimator.includes('value="website"'), 'the quiz offers a website');
  assert.ok(estimator.includes('value="ads"'), 'the quiz offers advertising');
  assert.ok(estimator.includes('value="ai"'), 'the quiz offers AI help');
  assert.ok(estimator.includes('value="all"'), 'the quiz offers all three services');
  assert.ok(estimator.includes('value="ads-starter"'), 'the quiz offers the Meta test first');
  assert.ok(estimator.includes('value="ads-both"'), 'the quiz offers both ad channels');
  assert.ok(estimator.includes('value="ai-receptionist"'), 'the quiz offers the receptionist');
  assert.ok(estimator.includes('value="ai-pack"'), 'the quiz offers the AI pack');
  assert.ok(estimator.includes('if (pages === "20") id = "scale";'), '10 to 20 pages recommends Scale');
  assert.ok(estimator.includes('else if (pages === "10" || job !== "inform") id = "grow";'), '5 to 10 pages, or a booking/sales job, recommends Grow');
  assert.ok(estimator.includes('id = "growth-engine";'), 'all three services recommend the Growth Engine');
  assert.ok(estimator.includes('cartProducts[product]'), 'the quiz prices come from the cart catalog');
  assert.ok(estimator.includes('btn.dataset.priceYear = r.yearCents ? String(r.yearCents) : "";'), 'monthly-only recommendations carry no yearly price');
  const en = read('src/lib/i18n/en.ts');
  assert.ok(en.includes('title: "Find what you need in 5 seconds"'), 'the quiz title is 5 seconds, not 15');
  const adsCard = read('src/components/pricing/AdsPackCard.astro');
  assert.ok(adsCard.includes('priceCentsFor("ads-meta", "month")'), 'the ads card prices the single channel from the catalog');
  assert.ok(adsCard.includes('priceCentsFor("ads-both", "month")'), 'the ads card prices both channels from the catalog');
  assert.equal(adsCard.includes('89999'), false, 'the ads card carries no stale single-channel cents');
  assert.equal(adsCard.includes('134999'), false, 'the ads card carries no stale both-channels cents');
  const aiCards = read('src/components/pricing/AiPackCards.astro');
  assert.ok(aiCards.includes('priceCentsFor("ai-receptionist", "month")'), 'the AI cards price the receptionist from the catalog');
  assert.ok(aiCards.includes('priceCentsFor("ai-pack", "month")'), 'the AI cards price the pack from the catalog');
  const home = read('src/components/pages/HomePage.astro');
  assert.ok(home.includes('<PlanEstimator locale={locale} />'), 'the home page shows the quiz');
  const pricing = read('src/components/pages/PricingPage2.astro');
  assert.ok(pricing.includes('<PlanEstimator locale={locale} showCompare={false} service="website" />'), 'the live pricing page shows the quiz without the compare link, website-only');
});

test('the quiz works after a ClientRouter navigation, and the pricing quiz is website-only', () => {
  // The quiz was dead after a ClientRouter navigation (home -> /pricing):
  // the module script runs once per page load and never re-bound, so
  // clicking an option did nothing. Same failure the pills had, same fix.
  const estimator = read('src/components/pricing/PlanEstimator.astro');
  assert.ok(estimator.includes('<script data-astro-rerun>'), 'the quiz script re-runs on navigation');
  assert.ok(estimator.includes('document.addEventListener("astro:page-load", initEstimators)'), 'the quiz re-inits on page-load');
  assert.ok(estimator.includes('if (el.dataset.estimatorInit === "1") return;'), 'a re-init does not double-bind');
  assert.ok(estimator.includes('render();'), 'the follow-ups show on init, not only on change');
  // On /pricing the visitor already picked the service with the pill, so
  // the quiz there skips the service question and opens the website
  // follow-ups directly instead of proposing all services.
  assert.ok(estimator.includes('data-est-fixed-service={service}'), 'the fixed service reaches the script');
  assert.ok(estimator.includes('hidden={service !== undefined}'), 'the service question hides when the service is fixed');
  assert.ok(estimator.includes('return fixedService || read("est-service");'), 'the fixed service drives the follow-ups');
  assert.ok(estimator.includes('.estimator-q[hidden] {'), 'the hidden service question is really hidden (display: grid would beat hidden)');
  // The home quiz keeps the full service picker: no fixed service there.
  const home = read('src/components/pages/HomePage.astro');
  assert.ok(home.includes('<PlanEstimator locale={locale} />'), 'the home quiz still asks the service first');
});

test('the pricing card buttons wrap instead of cutting the label off', () => {
  // "Choose Scale · C$3,499.90/yr →" outgrows the plan button below
  // about 1150px of viewport (the card keeps 52px of inline padding),
  // and .btn's nowrap + overflow: clip cut it off instead of wrapping.
  const css = read('src/styles/global.css');
  const at = css.indexOf('.btn [data-cta-label] {');
  assert.ok(at > 0, 'the pricing CTA label rule exists');
  const block = css.slice(at, css.indexOf('}', at));
  assert.match(block, /white-space:\s*normal/, 'the label wraps to a second line');
  assert.match(block, /line-height:\s*1\.35/, 'the wrapped label keeps readable line height');
});

test('the pricing chooser has no Services pill: Ads, Web and Services only', () => {
  // The Services pill showed all three panels at once and was removed:
  // the chooser is three tabs, Web by default.
  const page = read('src/components/pages/PricingPage2.astro');
  assert.ok(!page.includes('data-service-pill="services"'), 'no Services pill in the chooser');
  assert.ok(!page.includes('p2-tab-services'), 'no Services pill id');
  assert.ok(!page.includes('ALL_PANELS'), 'no show-all branch left in the switch script');
  for (const pill of ['ads', 'web', 'ai']) {
    assert.ok(page.includes(`data-service-pill="${pill}"`), `the ${pill} pill is still there`);
  }
  assert.ok(page.includes('var order = ["ads", "web", "ai"];'), 'arrow keys walk Ads, Web, AI');
});

test('the billing toggle meets the 44px touch target, and the Extra Page term uses no singular "frais"', () => {
  // The shared billing toggle rendered 40px tall on /pricing and
  // /fr/tarifs (live-measured 2026-12-07, both locales): 9px padding
  // around a 0.9rem line at 1.5 line-height. The start page already
  // worked around it with a scoped min-height; the shared rule now
  // carries the 44px minimum itself (asserted in the Nov 28 test), so
  // the scoped override is gone.
  const start = read('src/components/pages/StartPage.astro');
  assert.ok(!start.includes('.sel-billing .billing-opt'), 'no scoped billing-opt override left on the start page');
  // "frais" is plural-only: the FR terms note for the Extra Page add-on
  // said "est un frais unique". Same class as the homepage, service
  // pages and guides batches.
  const fr = read('src/lib/i18n/fr.ts');
  assert.ok(!fr.includes('un frais unique'), 'no singular "frais" left for the Extra Page term');
  assert.ok(fr.includes('est un paiement unique'), 'the Extra Page term says "un paiement unique"');
});

test('the Ads Pack CTA announces the picked channel', () => {
  // Switching channels updated the card price and the visible CTA label
  // but left aria-label/title on the old channel: with no Ads variant
  // in the cart, no cart change fires, so the cart layer never rebuilt
  // the accessible name (live-verified 2026-12-07: "Add Ads Packages
  // (Meta + Google) to cart" stayed after picking Meta). The channel
  // handler now rewrites the accessible name from the add template.
  const card = read('src/components/pricing/AdsPackCard.astro');
  assert.ok(card.includes('data-add-template={t.cart.add}'), 'the CTA carries the add template');
  assert.ok(card.includes('btn.setAttribute("aria-label", addLabel)'), 'the channel handler rewrites the aria-label');
  assert.ok(card.includes('btn.title = addLabel;'), 'the channel handler rewrites the title');
  // The bundled channel-picker script ran once with no page-load
  // re-init, so after navigating away and back the fresh card's radio
  // pills updated nothing (stale CTA label, aria name and cart swap).
  assert.ok(card.includes('document.addEventListener("astro:page-load", initAdsPack)'), 'the channel picker re-inits after client-side navigation');
  const channelAt = card.indexOf('.bc-channel {');
  assert.ok(channelAt > 0, 'the channel pill rule exists');
  assert.match(card.slice(channelAt, card.indexOf('}', channelAt)), /min-height:\s*44px/, 'channel pills meet the 44px touch target');
});

test('the footer Ads anchor opens the Ads tab, the estimator announces and stays in sync, compare marks render', () => {
  // /pricing#ads-h had no matching id on the live page (only the
  // legacy /pricing2 page had one) and the Ads panel hides behind its
  // tab, so the footer Ads link landed on the Web tab.
  const page = read('src/components/pages/PricingPage2.astro');
  assert.ok(page.includes('<h2 id="ads-h"'), 'the Ads panel heading carries the footer anchor');
  assert.ok(page.includes('window.location.hash !== "#ads-h"'), 'the hash opens the Ads tab');
  assert.ok(page.includes('window.addEventListener("hashchange", openAdsFromHash)'), 'a same-page footer click opens the Ads tab too');
  // Every estimator answer change reset its CTA to monthly/not-added,
  // even with the plan in the cart or yearly billing on, and the
  // result was never announced to screen readers.
  const estimator = read('src/components/pricing/PlanEstimator.astro');
  assert.ok(estimator.includes('data-estimator-result aria-live="polite"'), 'the recommendation is announced');
  assert.ok(estimator.includes('window.dispatchEvent(new CustomEvent("webao:cart-change"))'), 'the CTA re-syncs against the real cart and billing term');
  // The compare table's not-included mark was U+2715, which renders
  // as a tofu box in fonts without it (live-verified 2026-12-19);
  // the multiplication sign is in every font.
  const compare = read('src/components/pricing/CompareTable.astro');
  assert.equal(compare.includes('✕'), false, 'no tofu-prone mark left in the compare table');
  assert.ok(compare.includes('aria-hidden="true">×</span>'), 'the not-included mark is the multiplication sign');
});

test('the estimator price follows the billing term and tab arrows move from the focused tab', () => {
  // On yearly billing the estimator CTA showed the yearly price while
  // the result price line above it kept showing the monthly price.
  const estimator = read('src/components/pricing/PlanEstimator.astro');
  assert.ok(estimator.includes('priceEl.textContent = priceText(r);'), 'the result price is term-aware');
  assert.ok(estimator.includes('window.localStorage.getItem("webao_billing_v1") === "year"'), 'the persisted term drives the price');
  assert.ok(estimator.includes('window.addEventListener("webao:billing-change"'), 'a term switch re-prices the result');
  assert.ok(estimator.includes('return yearly && r.annual ? r.annual : r.monthly;'), 'monthly-only picks stay monthly');
  // All three service tabs are tabbable, so focus can sit on an
  // unselected tab; arrows based on the selected tab skipped a
  // service, and Home/End did nothing when their panel was open.
  const page = read('src/components/pages/PricingPage2.astro');
  assert.ok(page.includes('event.target.closest("[data-service-pill]")'), 'arrows start from the focused tab');
  assert.ok(page.includes('if (next !== current) show(next);'), 'Home/End still move focus when the panel is already open');
});

test('the Ads Starter trial is always visible in the Ads card', () => {
  // The trial vanished whenever yearly billing was active or the
  // channel was not Meta: the card hid it on both. It is a separate
  // trial block now, always shown, and its own copy says Meta-only.
  const card = read('src/components/pricing/AdsPackCard.astro');
  assert.ok(card.includes('data-ads-starter'), 'the trial block is in the card');
  assert.ok(!card.includes('syncStarter'), 'no channel/billing hiding logic left');
  assert.ok(!card.includes('isYearlyBilling'), 'no yearly check left');
  assert.ok(!card.includes('.bc-starter[hidden]'), 'no hidden rule left for the trial block');
});

test('the bundle carousel cards clear the pills on short viewports', () => {
  // The tallest bundle card covered the pills row on short viewports:
  // the old scale only subtracted 100px and divided by 560px, which
  // assumed a shorter card and no UI zone at the stage bottom.
  const carousel = read('src/components/pricing/BundleCarousel.astro');
  const at = carousel.indexOf('.bcard {');
  assert.ok(at > 0, 'the card rule exists');
  const block = carousel.slice(at, carousel.indexOf('}', carousel.indexOf('scale:', at)) + 1);
  assert.match(block, /top:\s*42%/, 'the card sits higher in the stage');
  assert.match(block, /scale:\s*min\(1, calc\(\(100svh - 280px\) \/ 720px\)\)/, 'the scale reserves the pills zone and the tallest card');
  // The pill and arrow targets used the full scroll distance while
  // progress() reaches 1 at 70% of it, so the third card's target read
  // as progress 0.95 and rounded up to the fourth: its pill could never
  // be landed on. All three conversions share one factor now.
  assert.ok(carousel.includes('var progressEnd = 0.7;'), 'one shared progress factor');
  assert.ok(carousel.includes('top + (i / segCount) * progressEnd * total'), 'goTo lands on the card it names');
  assert.ok(carousel.includes('snapY = top + nearest * progressEnd * total;'), 'the snap correction lands on the nearest card');
});

test('the bundle carousel becomes a full-size stacked grid on phones', () => {
  // On a phone the ring's scale (~0.53 on a ~660px viewport, on a 340px
  // card) shrank the bundles to ~180px wide. The scroll stage hides and
  // the static grid shows the same cards full size instead.
  const carousel = read('src/components/pricing/BundleCarousel.astro');
  const at = carousel.indexOf('@media (max-width: 819px)');
  assert.ok(at > 0, 'the phone media query exists');
  const block = carousel.slice(at, carousel.indexOf('</style>', at));
  assert.match(block, /\.bundle-scroll\s*\{\s*display:\s*none;\s*\}/, 'the scroll stage hides on phones');
  assert.match(block, /\.bundle-static\s*\{\s*display:\s*block;\s*\}/, 'the static grid shows on phones');
});

test('the AI services are named without AI: Receptionist, Smart Follow-up, Services', () => {
  // The pill, the /start group and the two product names drop "AI":
  // the tab is Services, the products are Receptionist and Smart Follow-up.
  const en = read('src/lib/i18n/en.ts');
  const fr = read('src/lib/i18n/fr.ts');
  const checkout = read('worker/checkout.ts');
  assert.ok(en.includes('pillAi: "Services"'), 'the EN pill is Services');
  assert.ok(fr.includes('pillAi: "Services"'), 'the FR pill is Services');
  assert.ok(en.includes('aiReceptionist: "Receptionist"'), 'the EN receptionist drops AI');
  assert.ok(fr.includes('aiReceptionist: "Réceptionniste"'), 'the FR receptionist drops IA');
  assert.ok(en.includes('aiFollowup: "Smart Follow-up"'), 'the EN follow-up is Smart Follow-up');
  assert.ok(fr.includes('aiFollowup: "Suivi intelligent"'), 'the FR follow-up is Suivi intelligent');
  assert.ok(checkout.includes('"ai-receptionist": "Receptionist"'), 'checkout names the Receptionist');
  assert.ok(checkout.includes('"ai-followup": "Smart Follow-up"'), 'checkout names the Smart Follow-up');
  for (const [name, src] of [['en', en], ['fr', fr], ['checkout', checkout]]) {
    assert.ok(!src.includes('AI Receptionist'), `no AI Receptionist left in ${name}`);
    assert.ok(!src.includes('AI Follow-up'), `no AI Follow-up left in ${name}`);
  }
});

test('the AI services are yearly available, like the plans', () => {
  // Receptionist and Follow-up were monthly-only; the Online
  // Receptionist already had a yearly term. All three now follow the
  // billing toggle on the card and in the quiz.
  const catalog = read('src/lib/cart-catalog.ts');
  assert.match(catalog, /"ai-receptionist": \{[^}]*yearCents: 29999 \* TEN_MONTHS/, 'Receptionist yearly is 10x monthly');
  assert.match(catalog, /"ai-followup": \{[^}]*yearCents: 9999 \* TEN_MONTHS/, 'Follow-up yearly is 10x monthly');
  const cards = read('src/components/pricing/AiPackCards.astro');
  assert.ok(cards.includes('yearlyPriceCents: priceCentsFor("ai-receptionist", "year")'), 'the Receptionist card offers the yearly term');
  assert.ok(cards.includes('yearlyPriceCents: priceCentsFor("ai-followup", "year")'), 'the Follow-up card offers the yearly term');
  const estimator = read('src/components/pricing/PlanEstimator.astro');
  assert.ok(estimator.includes('yearlyLabel(cartProducts["ai-receptionist"]?.yearCents ?? 0)'), 'the quiz shows the Receptionist yearly price');
  assert.ok(estimator.includes('yearlyLabel(cartProducts["ai-followup"]?.yearCents ?? 0)'), 'the quiz shows the Follow-up yearly price');
});

test('the AI Pack saving is the sum of its three services', () => {
  // The pack card said "Individual value C$499.97/mo" while the three
  // services on the same panel cost C$299.99 + C$149.99 + C$99.99 =
  // C$549.97, so the saving read C$99.98 instead of C$149.98. The
  // guides already state 549.97 / 149.98.
  const month = (id: string) => cartProducts[id].monthCents ?? 0;
  const individual = month('ai-receptionist') + month('aichat') + month('ai-followup');
  const pack = month('ai-pack');
  assert.equal(individual, 54997, 'the three AI services cost C$549.97/mo together');
  assert.equal(pack, 39999, 'the AI Pack costs C$399.99/mo');
  const fmt = (cents: number) => `C$${(cents / 100).toFixed(2)}`;
  for (const [name, dict, suffix] of [['en', en, '/mo'], ['fr', fr, '/mois']] as const) {
    const ai = dict.pricing.ai;
    assert.equal(ai.packIndividualValue, `${fmt(individual)}${suffix}`, `the ${name} pack card states the summed individual value`);
    assert.equal(ai.packMonthlySaving, `${fmt(individual - pack)}${suffix}`, `the ${name} pack card states the real monthly saving`);
  }
  // The estimator's AI Pack line said the same stale C$99.98 saving:
  // the quiz recommends the pack with whyAiPack, so it states the real
  // saving too, in each locale's format.
  const saving = individual - pack;
  assert.ok(en.estimator.whyAiPack.includes(`C$${(saving / 100).toFixed(2)}/mo`), 'the EN estimator states the real AI Pack saving');
  assert.ok(fr.estimator.whyAiPack.includes(`${(saving / 100).toFixed(2).replace('.', ',')} $/mois`), 'the FR estimator states the real AI Pack saving');
  // The two dead pricing keys are gone: the card prices the single
  // channel from metaPrice/bothPrice, and the chooser has no Services pill.
  for (const [name, dict] of [['en', en], ['fr', fr]] as const) {
    assert.equal((dict.pricing.adsPack as Record<string, unknown>).price, undefined, `no unused ads price in ${name}`);
    assert.equal((dict.pricing.revamped as Record<string, unknown>).pillServices, undefined, `no unused Services pill in ${name}`);
  }
});

test('the services home states the Online Receptionist at its catalog price', () => {
  // The services home said the Online Receptionist was C$99.99/mo while
  // the cart catalog charges C$149.99/mo (aichat) and every other page
  // states 149.99, so a buyer reading the hub would expect fifty dollars
  // less than the checkout charges.
  const cents = cartProducts.aichat.monthCents ?? 0;
  assert.equal(cents, 14999, 'the Online Receptionist costs C$149.99/mo in the catalog');
  const enHome = read('src/pages/services/index.astro');
  assert.ok(enHome.includes('online receptionist C$149.99/mo'), 'the EN services home states C$149.99/mo');
  assert.equal(enHome.includes('online receptionist C$99.99/mo'), false, 'no stale C$99.99/mo for the Online Receptionist in EN');
  const frHome = read('src/pages/fr/services/index.astro');
  assert.ok(frHome.includes('réceptionniste en ligne 149,99 $/mois'), 'the FR services home states 149,99 $/mois');
  assert.equal(frHome.includes('réceptionniste en ligne 99,99 $/mois'), false, 'no stale 99,99 $/mois for the Online Receptionist in FR');
  // The plans pages pointed pause at the Terms section below, which
  // covers cancel but never mentions pause; pause lives in the pricing
  // FAQ, so the copy points there instead.
  const plans = read('src/pages/services/monthly-website-plans/index.astro');
  assert.ok(plans.includes('Pause or cancel any time; the pricing page has the details.'), 'the EN plans page points pause at the pricing page');
  assert.equal(plans.includes('under the terms below'), false, 'no dangling pointer at the Terms section in EN');
  const plansFr = read('src/pages/fr/services/forfaits-mensuels-site-web/index.astro');
  assert.ok(plansFr.includes('Pause ou annulation en tout temps ; la page des tarifs donne les détails.'), 'the FR plans page points pause at the pricing page');
  assert.equal(plansFr.includes('selon les conditions ci-dessous'), false, 'no dangling pointer at the Conditions section in FR');
  // The Montreal "Who it is for" repeated its first word after the colon.
  const mtl = read('src/pages/services/montreal-web-design/index.astro');
  assert.equal(mtl.includes('home base: trades,'), false, 'no repeated "trades" in the EN Montreal page');
  const mtlFr = read('src/pages/fr/services/conception-site-web-montreal/index.astro');
  assert.equal(mtlFr.includes('comme base : métiers,'), false, 'no repeated "métiers" in the FR Montreal page');
});

test('the service pages link the paths and email named in their copy', () => {
  // Service copy names the next step as plain text ("Start on /start/
  // today, or email contact@webao.ca.") on most of the 170 service
  // pages, live-verified on /services/ads-starter/: neither mention was
  // a link. ServicePage now linkifies the locale's start/pricing/demos
  // paths and the contact email in intro, answer line, section bodies,
  // items, FAQ answers and sibling notes, and the standalone section,
  // sibling and related-demos links meet the 44px touch target.
  const component = read('src/components/pages/ServicePage.astro');
  assert.ok(component.includes('`${paths.start}/`'), 'ServicePage linkifies the locale start path');
  assert.ok(component.includes('`${paths.pricing}/`'), 'ServicePage linkifies the locale pricing path');
  assert.ok(component.includes('`${paths.demos}/`'), 'ServicePage linkifies the locale demos path');
  // The touchup FAQs name the free audit as plain text ("Get the free
  // audit at /audit/", FR /fr/eval/), live-verified unlinked while the
  // email beside it was a mailto. The audit path linkifies too.
  assert.ok(component.includes('`${paths.audit}/`'), 'ServicePage linkifies the locale audit path');
  assert.ok(component.includes('"contact@webao.ca"'), 'ServicePage linkifies the contact email');
  for (const expr of ['linkify(intro)', 'linkify(answerLine)', 'linkify(section.body)', 'linkify(item)', 'linkify(item.a)', 'linkify(sibling.note)']) {
    assert.ok(component.includes(expr), `ServicePage linkifies ${expr}`);
  }
  assert.ok(component.includes('min-height:44px'), 'standalone service links meet the 44px touch target');
  const related = read('src/components/RelatedDemos.astro');
  assert.match(related, /\.related-audit a \{[^}]*min-height: 44px/, 'the related-demos audit link meets the 44px touch target');
  // The thumbnail alt was the bare demo name, which the card text below
  // already announces; it now uses the carousel's descriptive alt
  // ("{name} homepage" / "Page d'accueil de {name}").
  assert.ok(related.includes('alt={t.home.proof.imgAlt.replace("{name}", d.name)}'), 'related demo thumbnails carry the descriptive alt');
});

test('the start summary never overlaps the page below it', () => {
  // When every branch was selected the sticky summary card grew past
  // the viewport and covered the trust strip and directions as they
  // scrolled under it. The card is capped and scrolls internally, the
  // steps live under the form, and the trailing rows sit in the form
  // column, so nothing ever slides under the card.
  const page = read('src/components/pages/StartPage.astro');
  assert.ok(page.includes('max-height: calc(100dvh - 104px);'), 'the summary card is capped to the viewport');
  assert.ok(page.includes('overflow-y: auto;'), 'the capped card scrolls internally');
  assert.ok(!page.includes('grid-column: 1 / -1;'), 'no full-width row left to slide under the card');
  const stepsAt = page.indexOf('<div class="sel-steps">');
  const formAt = page.indexOf('</form>');
  const asideAt = page.indexOf('</aside>');
  assert.ok(stepsAt > formAt && stepsAt > asideAt, 'the steps sit after the form, outside the summary card');
});

test('the demo cards have no dead gap above the action row', () => {
  // The grid stretches each row to its tallest card, and the card link
  // grew (flex: 1) while its children did not, so the extra height sat
  // as an empty gap between the name and the Quick look / Build row.
  const page = read('src/components/pages/DemosPage.astro');
  assert.match(page, /\.demo-thumb \{[^}]*flex:\s*1/, 'the thumb absorbs the stretched height');
});

test('preview pages hide the back button, keep the cursor, and stack the bar', () => {
  // The red back-to-WEBAO pill belongs on the standalone demo page; in
  // an iframe preview the host already has close and open controls.
  const hatch = read('src/components/demos/EscapeHatch.astro');
  assert.ok(hatch.includes('window.self !== window.top'), 'the pill hides when the demo is framed');
  // The custom cursor froze at the iframe edge: pointer events stop at
  // the boundary, so they are forwarded into the parent document.
  const cursor = read('src/components/anim/CustomCursor.astro');
  assert.ok(cursor.includes('scanIframes'), 'iframes are scanned for forwarding');
  assert.ok(cursor.includes('iframe.contentDocument'), 'the iframe document gets the listeners');
  assert.ok(cursor.includes('cursor:none !important'), 'the native cursor is hidden inside the preview');
  // The hero preview bar crowded its arrows under the toggles at the
  // preview's own narrow width; it stacks by container, not viewport.
  const preview = read('src/components/home/HeroPreview.astro');
  assert.ok(preview.includes('container-type: inline-size;'), 'the preview is a container');
  assert.ok(preview.includes('@container (max-width: 640px)'), 'the bar stacks when the preview is narrow');
});

test('the services home and branch pages exist, with the model page treatment', () => {
  for (const [path, key, schema] of [
    ['src/pages/services/index.astro', 'services', 'WEBAO services'],
    ['src/pages/services/websites/index.astro', 'serviceWebsites', 'Website design and monthly plans'],
    ['src/pages/services/ads/index.astro', 'serviceAds', 'Ads Packages'],
    ['src/pages/services/ai/index.astro', 'serviceAi', 'AI services'],
    ['src/pages/fr/services/index.astro', 'services', 'Services WEBAO'],
    ['src/pages/fr/services/sites-web/index.astro', 'serviceWebsites', 'Conception de site web et forfaits mensuels'],
    ['src/pages/fr/services/publicite/index.astro', 'serviceAds', 'Forfaits publicitaires'],
    ['src/pages/fr/services/ia/index.astro', 'serviceAi', 'Services IA'],
  ] as const) {
    const page = read(path);
    assert.ok(page.includes('<ServicePage'), `${path} uses the shared service page`);
    assert.ok(page.includes(`pageKey="${key}"`), `${path} carries pageKey ${key}`);
    assert.ok(page.includes(`name: "${schema}"`), `${path} carries its Service schema`);
    assert.ok(page.includes('serviceSchema={{'), `${path} carries its Service schema`);
  }
  const servicePage = read('src/components/pages/ServicePage.astro');
  assert.ok(servicePage.includes('<RelatedDemos locale={locale} ids={demoIds} heading={demosHeading} />'), 'service pages show three demo directions');
  assert.ok(servicePage.includes('t.ctaBand.title'), 'service pages end with the what-next band');
  const related = read('src/components/RelatedDemos.astro');
  assert.ok(related.includes('{d.tone}'), 'related demos show the demo tone');
  assert.equal(related.includes('localizedTone'), false, 'no localized tone field is used');
});

test('the audit pages show what a report looks like, labelled as an example', () => {
  // The sample scores are illustrative, so the page says so in both
  // locales; a real audit result never appears on the landing page.
  const enAudit = read('src/pages/audit.astro');
  assert.ok(enAudit.includes('What a report looks like'), 'the EN audit page has the sample-report section');
  assert.ok(enAudit.includes('Example scores for an example site, not a real audit.'), 'the EN sample is labelled as an example');
  assert.ok(enAudit.includes('52/100') && enAudit.includes('61/100') && enAudit.includes('48/100'), 'the EN sample shows three example scores');
  const frAudit = read('src/pages/fr/eval.astro');
  assert.ok(frAudit.includes('À quoi ressemble un rapport'), 'the FR audit page has the sample-report section');
  assert.ok(frAudit.includes("Scores d'exemple pour un site fictif, pas un vrai audit."), 'the FR sample is labelled as an example');
});

test('the image provenance list is well-formed and matches the catalog', () => {
  const sources = JSON.parse(read('src/lib/sources.json')) as Array<{
    demo: string;
    file: string;
    source: string;
    query: string;
  }>;
  assert.ok(sources.length > 100, `${sources.length} entries`);
  const ids = new Set(demos.map((demo) => demo.id));
  const files = new Set<string>();
  for (const entry of sources) {
    assert.ok(ids.has(entry.demo), `unknown demo ${entry.demo}`);
    assert.equal(files.has(entry.file), false, `duplicate file ${entry.file}`);
    files.add(entry.file);
    assert.match(entry.file, /^\/[\w\/.-]+\.(jpg|jpeg|png|webp)$/i, entry.file);
    assert.match(entry.source, /^https?:\/\//, entry.source);
    assert.notEqual(entry.query.trim(), '', entry.file);
  }
});

test('French strings are not left in English for the plan names', () => {
  // A light smell test: the two dictionaries must not be the same object and
  // a sample of user-facing strings must differ.
  const sample: Array<[string, string]> = [
    [en.pricing.hero.title, fr.pricing.hero.title],
    [en.pricing.addons.title, fr.pricing.addons.title],
    [en.terms.notes['1'].title, fr.terms.notes['1'].title],
    [en.cart.title, fr.cart.title],
  ];
  for (const [english, french] of sample) {
    assert.notEqual(english.trim(), '', String(english));
    assert.notEqual(french.trim(), '', String(french));
    assert.notEqual(english, french, `${english} is translated`);
  }
});

test('the service pages use the pricing SEO term and agree in French', () => {
  // The pricing page names the Launch SEO feature "Foundational SEO" /
  // "SEO fondamental"; the service pages drifted to "Basic SEO" /
  // "Référencement de base". The FR small-business page also had an
  // agreement slip: "mises à jour ... sont inclus" instead of "incluses".
  assert.ok(en.pricing.plans.launch.features.includes('Foundational SEO'), 'pricing EN calls it Foundational SEO');
  assert.ok(fr.pricing.plans.launch.features.includes('SEO fondamental'), 'pricing FR calls it SEO fondamental');
  const enServices = [
    'src/pages/services/montreal-web-design/index.astro',
    'src/pages/services/small-business-website-design/index.astro',
  ];
  const frServices = [
    'src/pages/fr/services/conception-site-web-montreal/index.astro',
    'src/pages/fr/services/conception-site-web-pme/index.astro',
    'src/pages/fr/services/forfaits-mensuels-site-web/index.astro',
  ];
  for (const path of enServices) {
    const page = read(path);
    assert.ok(page.includes('Foundational SEO'), `${path} uses the pricing term`);
    assert.equal(page.includes('Basic SEO') || page.includes('basic SEO'), false, `${path} has no "Basic SEO" left`);
  }
  for (const path of frServices) {
    const page = read(path);
    assert.ok(page.includes('SEO fondamental'), `${path} uses the pricing term`);
    assert.equal(page.includes('Référencement de base') || page.includes('référencement de base'), false, `${path} has no "Référencement de base" left`);
  }
  const frPme = read('src/pages/fr/services/conception-site-web-pme/index.astro');
  assert.ok(frPme.includes('sont incluses dans les frais mensuels'), 'the FR small-business FAQ agrees "mises à jour" with "incluses" and uses the plural "frais"');
  // "Frais" is a plural-only noun: the FR service pages used the singular
  // articles "le / un / aucun" with it ("le frais mensuel", "Aucun frais
  // d'installation"), while the pricing copy already uses the correct
  // "Aucuns frais" / "les frais mensuels". No singular-article "frais"
  // may remain in any FR service page.
  const frServicePages = [
    ...frServices,
    'src/pages/fr/services/hebergement-entretien-site-web/index.astro',
  ];
  for (const path of frServicePages) {
    const page = read(path);
    for (const bad of ['le frais ', 'un frais', 'Aucun frais']) {
      assert.equal(page.includes(bad), false, `${path} has no "${bad}" left`);
    }
  }
  // The Montreal pages name the 47-demo catalog as the source of the demo
  // directions; the mention links to the catalog instead of leaving the
  // reader to find it.
  const montrealEn = read('src/pages/services/montreal-web-design/index.astro');
  assert.ok(montrealEn.includes('href: "/demos/"'), 'EN Montreal page links to the demo catalog');
  const montrealFr = read('src/pages/fr/services/conception-site-web-montreal/index.astro');
  assert.ok(montrealFr.includes('href: "/fr/demos/"'), 'FR Montreal page links to the demo catalog');
});

test('the guide pages use the pricing SEO term, the Ads Packages name, and the full Bill 96 exceptions', () => {
  // Same drift as the service pages: the guides said "Basic SEO" /
  // "SEO de base" while pricing calls the feature "Foundational SEO" /
  // "SEO fondamental", the EN ads guide heading said "Ads Pack", and the
  // Bill 96 guides listed only three of Educaloi's four limited exceptions.
  assert.ok(en.pricing.plans.launch.features.includes('Foundational SEO'), 'pricing EN calls it Foundational SEO');
  assert.ok(fr.pricing.plans.launch.features.includes('SEO fondamental'), 'pricing FR calls it SEO fondamental');
  const enGuides = [
    'src/pages/guides/index.astro',
    'src/pages/guides/ai-receptionist-small-business/index.astro',
    'src/pages/guides/meta-vs-google-ads-small-business/index.astro',
    'src/pages/guides/quebec-bill-96-website/index.astro',
    'src/pages/guides/quebec-law-25-website/index.astro',
    'src/pages/guides/small-business-seo-basics/index.astro',
    'src/pages/guides/website-cost-canada/index.astro',
    'src/pages/guides/website-that-brings-quote-requests/index.astro',
    'src/pages/guides/what-to-prepare-for-your-website/index.astro',
    'src/pages/guides/when-to-redesign-your-website/index.astro',
  ];
  const frGuides = [
    'src/pages/fr/guides/index.astro',
    'src/pages/fr/guides/bases-seo-pme/index.astro',
    'src/pages/fr/guides/cout-site-web-canada/index.astro',
    'src/pages/fr/guides/loi-25-site-web-quebec/index.astro',
    'src/pages/fr/guides/loi-96-site-web-quebec/index.astro',
    'src/pages/fr/guides/meta-ou-google-ads-pme/index.astro',
    'src/pages/fr/guides/preparer-votre-site-web/index.astro',
    'src/pages/fr/guides/quand-refaire-votre-site-web/index.astro',
    'src/pages/fr/guides/receptionniste-ia-pme/index.astro',
    'src/pages/fr/guides/site-web-demandes-soumission/index.astro',
  ];
  for (const path of enGuides) {
    const page = read(path);
    assert.equal(page.includes('Basic SEO') || page.includes('basic SEO'), false, `${path} has no "Basic SEO" left`);
  }
  for (const path of frGuides) {
    const page = read(path);
    assert.equal(page.includes('SEO de base'), false, `${path} has no "SEO de base" left`);
  }
  const enAds = read('src/pages/guides/meta-vs-google-ads-small-business/index.astro');
  assert.ok(enAds.includes('What the Ads Packages include'), 'the EN ads guide heading uses the Ads Packages name');
  const enBill96 = read('src/pages/guides/quebec-bill-96-website/index.astro');
  assert.ok(enBill96.includes('an event intended solely for a specialized or limited public'), 'the EN Bill 96 guide lists the fourth Educaloi exception');
  const frBill96 = read('src/pages/fr/guides/loi-96-site-web-quebec/index.astro');
  assert.ok(frBill96.includes('un événement destiné uniquement à un public spécialisé ou limité'), 'the FR Bill 96 guide lists the fourth Educaloi exception');
});

test('the guide pages link the start page and use the plural of "frais"', () => {
  // Every guide's "How to start" copy says "Go to /start ..." / "Allez à
  // /fr/commencer ..." as plain text. GuidePage now renders the start
  // path as a link
  // in section bodies, items, subsection bodies and FAQ answers. And
  // "frais" is plural-only in French, so "Aucun frais" is wrong where the
  // guides used it; the site's own pricing copy says "Aucuns frais".
  const component = read('src/components/pages/GuidePage.astro');
  assert.ok(component.includes('const startPath = paths.start'), 'GuidePage reads the locale start path');
  assert.ok(component.includes('startLinkParts(section.body)'), 'GuidePage linkifies section bodies');
  assert.ok(component.includes('startLinkParts(item)'), 'GuidePage linkifies section items');
  assert.ok(component.includes('startLinkParts(sub.body)'), 'GuidePage linkifies subsection bodies');
  assert.ok(component.includes('startLinkParts(item.a)'), 'GuidePage linkifies FAQ answers');
  const guideFiles = [
    'src/pages/guides/ai-receptionist-small-business/index.astro',
    'src/pages/guides/meta-vs-google-ads-small-business/index.astro',
    'src/pages/guides/quebec-bill-96-website/index.astro',
    'src/pages/guides/quebec-law-25-website/index.astro',
    'src/pages/guides/small-business-seo-basics/index.astro',
    'src/pages/guides/website-cost-canada/index.astro',
    'src/pages/guides/website-that-brings-quote-requests/index.astro',
    'src/pages/guides/what-to-prepare-for-your-website/index.astro',
    'src/pages/guides/when-to-redesign-your-website/index.astro',
    'src/pages/fr/guides/bases-seo-pme/index.astro',
    'src/pages/fr/guides/cout-site-web-canada/index.astro',
    'src/pages/fr/guides/loi-25-site-web-quebec/index.astro',
    'src/pages/fr/guides/loi-96-site-web-quebec/index.astro',
    'src/pages/fr/guides/meta-ou-google-ads-pme/index.astro',
    'src/pages/fr/guides/preparer-votre-site-web/index.astro',
    'src/pages/fr/guides/quand-refaire-votre-site-web/index.astro',
    'src/pages/fr/guides/receptionniste-ia-pme/index.astro',
    'src/pages/fr/guides/site-web-demandes-soumission/index.astro',
  ];
  for (const path of guideFiles) {
    const page = read(path);
    // The helper renders one link per string, so a string must not hold
    // the start path twice.
    for (const match of page.matchAll(/"([^"]*(?:\/start|\/fr\/commencer)[^"]*)"/g)) {
      const text = match[1];
      const count = (text.match(/\/start/g) ?? []).length + (text.match(/\/fr\/commencer/g) ?? []).length;
      assert.equal(count, 1, `${path} holds the start path once per string`);
    }
    assert.equal(page.includes('Aucun frais'), false, `${path} has no singular "Aucun frais" left`);
  }
  assert.ok(read('src/pages/fr/guides/cout-site-web-canada/index.astro').includes('Aucuns frais'), 'the FR cost guide uses "Aucuns frais"');
});

test('the FR law guides link the French versions of their sources', () => {
  // The FR Bill 96 and Law 25 guides linked the English Educaloi, Fasken,
  // FCEI and Koumbit pages, with English labels, while each source
  // publishes the same page in French. A francophone reader following a
  // source link landed on an English page.
  const frBill96 = read('src/pages/fr/guides/loi-96-site-web-quebec/index.astro');
  assert.ok(frBill96.includes('https://educaloi.qc.ca/capsules/exigences-linguistiques-exploiter-une-entreprise-au-quebec/'), 'FR Bill 96 guide links the French Educaloi capsule');
  assert.ok(frBill96.includes('https://www.fasken.com/fr/knowledge/projet-de-loi-96/faq-pl96-comment-faire-affaire-au-quebec'), 'FR Bill 96 guide links the French Fasken FAQ');
  const frLaw25 = read('src/pages/fr/guides/loi-25-site-web-quebec/index.astro');
  assert.ok(frLaw25.includes('https://www.cfib-fcei.ca/fr/ressources/loi-25-questions-frequentes'), 'FR Law 25 guide links the French FCEI FAQ');
  assert.ok(frLaw25.includes('https://www.koumbit.org/fr/content/rendre-votre-site-web-conforme-la-loi-25-au-quebec'), 'FR Law 25 guide links the French Koumbit page');
  for (const page of [frBill96, frLaw25]) {
    assert.equal(page.includes('educaloi.qc.ca/en/'), false, 'no English Educaloi link left in the FR guides');
    assert.equal(page.includes('fasken.com/en/'), false, 'no English Fasken link left in the FR guides');
    assert.equal(page.includes('cfib-fcei.ca/en/'), false, 'no English FCEI link left in the FR guides');
    assert.equal(page.includes('koumbit.org/en/'), false, 'no English Koumbit link left in the FR guides');
  }
});

test('guide pages render the start CTA and use the Smart Follow-up name', () => {
  // Every guide passes a required startLabel, but GuidePage never rendered
  // it, so the pages had no Start button next to the preview and email
  // buttons. The eyebrow was plain text instead of a link back to the
  // guide index, and the sibling/index card links were under the 44px
  // touch target. The AI guide also used the old "AI Follow-up" /
  // "suivi IA" name; pricing calls the service Smart Follow-up /
  // Suivi intelligent.
  const component = read('src/components/pages/GuidePage.astro');
  assert.equal(component.split('{startLabel}').length - 1, 2, 'GuidePage renders the start CTA in both button rows');
  assert.ok(component.includes('href={paths.guideIndex}'), 'the Guides eyebrow links to the guide index');
  assert.ok(component.includes('min-height:44px'), 'sibling card links meet the 44px touch target');
  assert.ok(component.includes('faqs.length > 0 && faqHeading'), 'FAQ schema needs visible FAQs');
  for (const index of ['src/pages/guides/index.astro', 'src/pages/fr/guides/index.astro']) {
    assert.ok(read(index).includes('min-height:44px'), `${index} card links meet the 44px touch target`);
  }
  const enAi = read('src/pages/guides/ai-receptionist-small-business/index.astro');
  assert.ok(enAi.includes('heading: "Smart Follow-up"'), 'EN AI guide uses the Smart Follow-up name');
  assert.equal(enAi.includes('AI Follow-up'), false, 'no stale AI Follow-up name in the EN guide');
  const frAi = read('src/pages/fr/guides/receptionniste-ia-pme/index.astro');
  assert.ok(frAi.includes('heading: "Suivi intelligent"'), 'FR AI guide uses the Suivi intelligent name');
  assert.equal(frAi.includes('suivi IA'), false, 'no stale suivi IA name in the FR guide');
  assert.equal(frAi.includes('Suivi IA'), false, 'no stale Suivi IA name in the FR guide');
});

test('the ads guide upgrade price matches the pricing page and the catalog', () => {
  // The ads guide said the upgrade to both channels was "C$450 more per
  // month, plus a C$250 setup top-up" — the pre-rework prices (899.99 to
  // 1,349.99). The rework charges 649.99 for one channel and 999.99 for
  // both, so the upgrade is 350.00, and the catalog says no setup fee on
  // any Ads option. The guide's own answer line says "No setup fee".
  const single = cartProducts['ads-meta'].monthCents ?? 0;
  const both = cartProducts['ads-both'].monthCents ?? 0;
  assert.equal(single, 64999, 'one Ads channel costs C$649.99/mo in the catalog');
  assert.equal(both, 99999, 'both Ads channels cost C$999.99/mo in the catalog');
  assert.equal(both - single, 35000, 'the upgrade delta is C$350.00/mo');
  assert.ok(en.pricing.adsPack.upgradeNote.includes('C$350/mo more'), 'pricing EN states the C$350/mo upgrade');
  const enAds = read('src/pages/guides/meta-vs-google-ads-small-business/index.astro');
  assert.ok(enAds.includes('for C$350 more per month.'), 'the EN ads guide states the C$350 upgrade');
  assert.equal(enAds.includes('C$450'), false, 'no stale C$450 upgrade in the EN ads guide');
  assert.equal(enAds.includes('setup top-up'), false, 'no setup top-up in the EN ads guide');
  const frAds = read('src/pages/fr/guides/meta-ou-google-ads-pme/index.astro');
  assert.ok(frAds.includes('pour 350 $ CA/mois de plus.'), 'the FR ads guide states the 350 $ CA/mois upgrade');
  assert.equal(frAds.includes('450 $ CA/mois'), false, 'no stale 450 $ CA/mois upgrade in the FR ads guide');
  assert.equal(frAds.includes('supplément unique'), false, 'no setup top-up in the FR ads guide');
});

test('the mobile menu fits short viewports', () => {
  // The panel is position: fixed, so on a landscape phone (about 375px
  // tall) its roughly 450px of links, theme row and language switcher
  // run past the bottom edge with no way to reach them. The panel must
  // cap its own height at the viewport below the header and scroll.
  const css = read('src/styles/global.css');
  const at = css.indexOf('.mobile-panel {');
  assert.ok(at > 0, 'the mobile panel rule exists');
  const block = css.slice(at, css.indexOf('}', at));
  assert.match(block, /max-height:\s*calc\(100dvh - var\(--header-h\)\)/, 'the panel caps its height at the viewport');
  assert.match(block, /overflow-y:\s*auto/, 'the panel scrolls when it is taller than the viewport');
});

test('the desktop mega-menu stays hidden until it opens', () => {
  // The panel carries the hidden attribute until the menu opens, but the
  // .nav-mega rule sets display: flex, and an author display rule beats
  // the browser's built-in hidden styling, so the panel showed on every
  // page, all the time. The [hidden] rule below restores hidden as the
  // source of truth.
  const css = read('src/styles/global.css');
  const at = css.indexOf('.nav-mega[hidden] {');
  assert.ok(at > 0, 'the .nav-mega[hidden] rule exists');
  const block = css.slice(at, css.indexOf('}', at));
  assert.match(block, /display:\s*none/, 'a hidden panel is not displayed');
});

test('the header controls meet the 44px touch target and the row still fits at 320px', () => {
  // The menu toggle, theme toggle and mobile flag toggle sat at 40px,
  // below the site's 44px minimum (EscapeHatch, portal buttons,
  // carousel nav, pricing cart button, header cart button) — the theme
  // toggle live-measured 40x40 on webao.ca 2026-11-21, the menu button
  // hidden at desktop width. At 44px each, the smallest-phone row needs
  // the 360px tightening (26px brand, 6px gaps, 8px inner gap) to stay
  // inside the 288px available at a 320px viewport.
  const css = read('src/styles/global.css');
  const rule = (selector: string): string => {
    const at = css.indexOf(selector);
    assert.ok(at > 0, `${selector} rule exists`);
    return css.slice(at, css.indexOf('}', at));
  };
  for (const selector of ['.menu-toggle {', '.theme-toggle {']) {
    const block = rule(selector);
    assert.match(block, /width:\s*44px/, `${selector} is 44px wide`);
    assert.match(block, /height:\s*44px/, `${selector} is 44px tall`);
  }
  const switcher = read('src/components/ui/LanguageSwitcher.astro');
  const toggleAt = switcher.indexOf('.lang-switcher.lang-toggle {');
  assert.ok(toggleAt > 0, 'the flag toggle rule exists');
  const toggleBlock = switcher.slice(toggleAt, switcher.indexOf('}', toggleAt));
  assert.match(toggleBlock, /width:\s*44px/, 'the flag toggle is 44px wide');
  assert.match(toggleBlock, /height:\s*44px/, 'the flag toggle is 44px tall');
  const narrow = css.slice(css.indexOf('@media (max-width: 360px)'));
  assert.match(narrow, /\.brand-logo \{\s*height:\s*26px/, 'the brand shrinks to 26px at 360px');
  assert.match(narrow, /\.header-right \{\s*gap:\s*6px/, 'the header gaps tighten to 6px at 360px');
  assert.match(narrow, /\.header-inner \{\s*gap:\s*8px/, 'the inner gap tightens to 8px at 360px');
});

test('the mobile menu Escape handler does not pile up, and the chrome keeps no dead selectors', () => {
  // initLayout runs on every astro:page-load, and the menu's Escape
  // handler is a document-level listener: the old code added a new one
  // per client-router navigation while the panel it closed was already
  // detached, so stale listeners accumulated for the session. The stored
  // handler is now removed before the new one is added, the same pattern
  // as scrollCleanup. The chrome also carried selectors that could never
  // match: .brand-mark / .brand-domain have no such element anywhere,
  // .mobile-panel a:last-child never matches (the switcher div is the
  // panel's last child), and navLinks.process was never read. The footer
  // Ads link now lands on the Ads Pack section instead of the top of
  // the pricing page: the #ads-h anchor already exists there.
  const layout = read('src/layouts/BaseLayout.astro');
  assert.match(layout, /let menuKeyHandler: \(\(e: KeyboardEvent\) => void\) \| null = null/, 'the handler is stored module-level');
  assert.match(layout, /document\.removeEventListener\('keydown', menuKeyHandler\)/, 'the old handler is removed before the new one is added');
  assert.match(layout, /menuKeyHandler = onKeyDown/, 'the new handler is stored');
  assert.ok(layout.includes('href={`${navLinks.pricing}#ads-h`}>{t.footer.adsPackages}'), 'the footer Ads link lands on the Ads Pack section');
  assert.equal(layout.includes('process: locale === "fr"'), false, 'the unused navLinks.process key is gone');
  const css = read('src/styles/global.css');
  assert.equal(css.includes('.brand-mark'), false, 'no .brand-mark rule remains');
  assert.equal(css.includes('.brand-domain'), false, 'no .brand-domain rule remains');
  assert.equal(css.includes('.mobile-panel a:last-child'), false, 'no .mobile-panel a:last-child rule remains');
});

test('the footer AI services link lands on the AI page, and the back-to-top button stays out of the tab order while hidden', () => {
  // The footer Services column carried a link labelled "Services" that
  // pointed at the top of the pricing page: the same text as its column
  // heading, and no AI content at the target. The AI services hub
  // (/services/ai, /fr/services/ia) is the page the key names, so the
  // link now reads "AI services" / "Services IA" and lands there.
  const layout = read('src/layouts/BaseLayout.astro');
  assert.ok(layout.includes('serviceAi: localizedPaths[locale].serviceAi'), 'navLinks carries the AI services path');
  assert.ok(layout.includes('href={navLinks.serviceAi}>{t.footer.aiServices}'), 'the footer AI services link lands on the AI page');
  assert.equal(layout.includes('href={navLinks.pricing}>{t.footer.aiServices}'), false, 'the footer AI services link no longer points at pricing');
  assert.equal(en.footer.aiServices, 'AI services', 'EN footer AI services label');
  assert.equal(fr.footer.aiServices, 'Services IA', 'FR footer AI services label');
  // The back-to-top button carries the hidden attribute until the page
  // is scrolled, but the .to-top rule sets display: grid, and an author
  // display rule beats the browser's built-in hidden styling, so the
  // button sat in the tab order while invisible (live-verified
  // 2026-12-03: the 113th Tab from the top of the home page landed on
  // it). The [hidden] rule below restores hidden as the source of truth.
  const css = read('src/styles/global.css');
  const at = css.indexOf('.to-top[hidden] {');
  assert.ok(at > 0, 'the .to-top[hidden] rule exists');
  const block = css.slice(at, css.indexOf('}', at));
  assert.match(block, /display:\s*none/, 'a hidden back-to-top button is not displayed');
  // The custom cursor paused while the intro ran, but the intro is
  // archived and no element ever adds wi-run any more, so the check
  // never fired; the cursor now only pauses for the journey cursor.
  const cursor = read('src/components/anim/CustomCursor.astro');
  assert.equal(cursor.includes('classList.contains("wi-run")'), false, 'no dead intro check remains in the cursor');
  // The language switcher group label was hardcoded English on the FR
  // page; it is now localized like the rest of the chrome.
  const switcher = read('src/components/ui/LanguageSwitcher.astro');
  assert.ok(switcher.includes('aria-label={t.nav.langSwitcher}'), 'the switcher group label is localized');
  assert.equal(en.nav.langSwitcher, 'Language switcher', 'EN switcher label');
  assert.equal(fr.nav.langSwitcher, 'Sélecteur de langue', 'FR switcher label');
});

test('the current page is marked in the header and mobile nav, and the menu button names its next action', () => {
  // #67 wired aria-current only into the mega-menu links, which sit in a
  // closed panel: on /pricing and /fr/contact the current page's own nav
  // link carried no aria-current and no active pill (live-verified
  // 2026-12-15), and the mobile panel marked nothing either. The top
  // links and panel links now carry aria-current="page", and the
  // Services trigger carries aria-current="true" when the page is one of
  // its targets. The menu button also kept the label "Open menu" while
  // open; setMenu now owns the state and swaps the label, and the
  // mega-menu Escape handler is stored and removed like the mobile
  // menu's instead of piling up one document listener per navigation.
  // Footer column headings were h4 under page h2s, skipping a level;
  // they are h2 now, styled identically.
  const layout = read('src/layouts/BaseLayout.astro');
  for (const key of ['demos', 'pricing', 'audit', 'contact', 'portal', 'support']) {
    assert.ok(
      layout.includes(`aria-current={isCurrent(navLinks.${key}) ? "page" : undefined}`),
      `the ${key} nav link marks the current page`,
    );
  }
  assert.ok(layout.includes('aria-current={megaCurrent ? "true" : undefined}'), 'the Services trigger marks its section');
  assert.ok(layout.includes('pageKey.startsWith("service")'), 'service pages mark the Services trigger too');
  assert.ok(layout.includes('data-label-close={t.nav.closeMenu}'), 'the menu button carries its close label');
  assert.match(layout, /function setMenu\(open: boolean\)/, 'setMenu owns the menu state');
  assert.match(layout, /let megaKeyHandler: \(\(e: KeyboardEvent\) => void\) \| null = null/, 'the mega handler is stored module-level');
  assert.match(layout, /document\.removeEventListener\('keydown', megaKeyHandler\)/, 'the old mega handler is removed before the new one is added');
  assert.equal(layout.includes('<h4>'), false, 'no footer h4 remains');
  assert.equal(en.nav.closeMenu, 'Close menu', 'EN close-menu label');
  assert.equal(fr.nav.closeMenu, 'Fermer le menu', 'FR close-menu label');
  const css = read('src/styles/global.css');
  assert.ok(css.includes('.nav button[aria-current="true"]'), 'the current Services trigger gets the active pill');
  assert.ok(css.includes('.mobile-panel a[aria-current="page"]'), 'the current mobile link is marked');
  assert.ok(css.includes('.footer-col h2 {'), 'footer headings are styled as h2');
  assert.equal(css.includes('.footer-col h4'), false, 'no .footer-col h4 rule remains');
});

test('the skip link moves focus, mega-menu Escape stays closed, the footer year stays current', () => {
  // The anchor handler preventDefaulted every in-page link and only
  // scrolled: the skip link left keyboard focus on itself, so the next
  // Tab went back into the header. It now focuses the target (adding
  // tabindex="-1" when needed) and looks it up by id, not by selector.
  // Mega-menu Escape returned focus to the trigger, whose focus handler
  // reopened the panel 120ms later; that one focus is now suppressed.
  // The footer year was baked in at build time, so a static site not
  // rebuilt over New Year would show the old year; the client updates
  // it, with the build-time value as the no-JS fallback. The mobile
  // language options were 42px tall, under the 44px touch target.
  const layout = read('src/layouts/BaseLayout.astro');
  assert.ok(layout.includes("document.getElementById(id.slice(1))"), 'anchors resolve by id');
  assert.ok(layout.includes("target.focus({ preventScroll: true })"), 'anchor clicks move focus to the target');
  assert.ok(layout.includes("target.setAttribute('tabindex', '-1')"), 'non-focusable targets become focusable');
  assert.ok(layout.includes('let suppressFocusOpen = false'), 'the Escape focus return is suppressed once');
  assert.ok(layout.includes('suppressFocusOpen = true'), 'Escape arms the suppression before focusing');
  assert.ok(layout.includes('data-copyright-year'), 'the footer year carries its update hook');
  assert.ok(layout.includes("querySelector('[data-copyright-year]')"), 'the client refreshes the footer year');
  const css = read('src/styles/global.css');
  assert.ok(css.includes('#main:focus { outline: none; }'), 'no outline box around the whole page');
  const switcher = read('src/components/ui/LanguageSwitcher.astro');
  assert.ok(switcher.includes('padding: 11px 10px'), 'mobile language options meet the 44px target');
});

test('the portal names what is still missing after a partial save, and shows the real ads budget floor', () => {
  // A partial onboarding save used to answer a bare "Saved.", so a client
  // could walk away thinking the build would start, while the "Still
  // needed: ..." template sat unused. The ads budget label likewise said
  // "min $1,500" for every pack, although Starter is $750 and both
  // channels $2,500; the ads services field also carried a "*" it never
  // had to earn (ads completeness does not require services).
  const portal = read('src/components/pages/PortalPage.astro');
  assert.ok(portal.includes('msg("[data-portal-msg-required]")'), 'the submit handler reads the still-needed template');
  assert.ok(portal.includes('r.data.client.onboardingComplete'), 'the submit handler branches on completeness');
  assert.ok(portal.includes('missingOnboarding(payload)'), 'the submit handler lists the missing fields');
  assert.ok(portal.includes('missingAds(r.data.ads)'), 'the ads submit handler lists the missing fields');
  assert.ok(portal.includes('r.data.ads.complete'), 'the ads submit handler branches on completeness');
  assert.ok(portal.includes('data-portal-msg-ads-budget'), 'the ads budget pattern template exists');
  assert.ok(portal.includes('client.ads.minBudget'), 'the budget label is rewritten from the per-variant floor');
  assert.ok(portal.includes('{copy.adsServices}'), 'the ads form uses its own services label');
  assert.ok(portal.includes('adsServices: "Your services"'), 'the EN ads services label has no asterisk');
  assert.ok(portal.includes('adsServices: "Vos services"'), 'the FR ads services label has no asterisk');
  assert.ok(portal.includes('adsBudgetPattern: "Monthly ad budget (min ${n})"'), 'the EN budget pattern takes the real floor');
  assert.ok(portal.includes('adsBudgetPattern: "Budget publicitaire mensuel (min {n} $)"'), 'the FR budget pattern takes the real floor');
  assert.ok(portal.includes('data-portal-changes-note rows="3" placeholder={copy.reviewNotePh} aria-label={copy.reviewNotePh}'), 'the review-changes note has an accessible name');
  assert.ok(portal.includes('client.business !== client.email'), 'the identity line does not repeat the email when no business name is set');
  // The ads trade select used to open on Plumbing: the first option was
  // selected by default, so a client who never touched it saved the wrong
  // trade and the form counted itself complete. It now opens on an empty
  // placeholder, and the "Still needed" label reads only the label text:
  // the select's option text would otherwise leak into the line.
  assert.ok(portal.includes('<option value="">{copy.adsTradePh}</option>'), 'the ads trade select opens on an empty placeholder');
  assert.ok(portal.includes('adsTradePh: "Select your trade"'), 'the EN trade placeholder exists');
  assert.ok(portal.includes('adsTradePh: "Choisissez votre métier"'), 'the FR trade placeholder exists');
  assert.ok(portal.includes('first.nodeType === 3 ? first.textContent : label.textContent'), 'the ads missing-field label reads the label text, not the select options');
  // The billing line showed the raw Stripe enum ("past_due"), unlocalized
  // jargon next to the localized "Billing" label. It now shows a
  // localized label, falling back to the raw value for an unknown status.
  assert.ok(portal.includes('data-portal-msg-billing-past-due'), 'the billing status has a localized label template');
  assert.ok(portal.includes('billingStatus: { active: "Active", past_due: "Past due", canceled: "Canceled", incomplete: "Incomplete", "one-time": "One-time", none: "None" }'), 'the EN billing labels exist');
  assert.ok(portal.includes('billingStatus: { active: "Actif", past_due: "En retard", canceled: "Annulé", incomplete: "Incomplet", "one-time": "Paiement unique", none: "Aucune" }'), 'the FR billing labels exist');
  assert.ok(portal.includes('msg("[data-portal-msg-billing-" + client.billingStatus + "]") || client.billingStatus'), 'the billing line falls back to the raw status for an unknown value');
  // The review-changes toggle gave no state to a screen reader and left
  // focus on the button when the note field opened.
  assert.ok(portal.includes('data-portal-changes-toggle aria-expanded="false"'), 'the review-changes toggle starts collapsed');
  assert.ok(portal.includes('changesToggle.setAttribute("aria-expanded", String(!box.hidden))'), 'the toggle announces its open state');
});

test('the portal survives a dropped connection, guards the ads save, and says what a blank review note needs', () => {
  // The portal's shared api() helper had no fetch-level catch, so a
  // dropped connection rejected the promise and left every submit frozen
  // (button disabled, status stuck on "Saving…" with no way back), while
  // the contact and support forms already catch their submits. The ads
  // form was also the only portal submit without an in-flight guard, so
  // a double-click saved twice. And sending review changes with an empty
  // note answered the generic "Something did not work", a dead end that
  // read as a failed send.
  const portal = read('src/components/pages/PortalPage.astro');
  assert.ok(portal.includes('.catch(function () { return { status: 0, data: { ok: false } }; })'), 'a failed fetch answers ok:false instead of rejecting');
  assert.ok(portal.includes("root.querySelector('[data-portal-ads-form] button[type=\"submit\"]')"), 'the ads submit handler holds its save button');
  assert.ok(portal.includes('btn.disabled = false;\n        if (r.data.ok) {'), 'the ads save button is re-enabled on the save response');
  assert.ok(portal.includes('reviewEmptyNote: "Write what should change before sending."'), 'the EN empty-note message exists');
  assert.ok(portal.includes('reviewEmptyNote: "Écrivez ce qui doit changer avant d\'envoyer."'), 'the FR empty-note message exists');
  assert.ok(portal.includes('data-portal-msg-review-empty'), 'the empty-note template is rendered for the script');
  assert.ok(portal.includes('msg("[data-portal-msg-review-empty]")'), 'an empty review note shows the empty-note message, not the generic error');
  assert.ok(portal.includes('root.querySelector("[data-portal-changes-note]").focus();'), 'an empty review note moves focus into the note field');
  assert.ok(portal.includes('if (!r.data.ok) return;\n        current = null;'), 'sign-out only switches to the sign-in form once the server confirms');
});

test('the portal reloads the full record after saves, guards access emails, and link buttons meet 44px', () => {
  // The onboarding and review answers carry the partial portalView (no
  // ads, services, viaAdmin or views), so rendering them hid the ads
  // card, the admin banner and the views line until a reload; those
  // handlers now reload /me like the ads save already did. The access
  // email buttons had no in-flight guard, so a double-click sent two
  // codes. And .ac-link (sign-in links, password reset, offer dismiss,
  // receipt link) rendered about 30px tall, below the 44px minimum.
  const portal = read('src/components/pages/PortalPage.astro');
  assert.equal((portal.match(/render\(r\.data\.client\)/g) || []).length, 2, 'only the full /me loads render directly');
  assert.ok(portal.includes('loadMe().then(function () {\n            btn.disabled = false;\n            notice(msg("[data-portal-msg-review-approved]"));'), 'approve reloads /me before announcing');
  assert.ok(portal.includes('loadMe().then(function () {\n            btn.disabled = false;\n            notice(msg("[data-portal-msg-review-changes]"));'), 'changes reloads /me before announcing');
  assert.ok(portal.includes('var complete = r.data.client.onboardingComplete;'), 'onboarding keeps the completeness answer across the reload');
  assert.ok(portal.includes('if(accessBusy||!email.reportValidity())return;'), 'access emails are guarded while sending');
  assert.ok(portal.includes('accessBtns.forEach(function(b){b.disabled=true});'), 'both access buttons are held while sending');
  assert.ok(portal.includes('.ac-link{') && portal.includes('min-height:44px;box-sizing:border-box'), 'link buttons meet the 44px touch target');
});

test('the portal can clear a lead outcome, lead contact details are tappable, and forms autofill', () => {
  // The clear button carries data-outcome="", but the click handler sent
  // `getAttribute("data-outcome") || null`, turning "" into null, which
  // the server rejects (only "booked", "not-fit" and "" are accepted):
  // clearing an outcome from the portal never worked. The lead card also
  // printed the phone and email as plain text, and the outcome re-render
  // dropped keyboard focus on the page body. The onboarding and ads
  // fields had no autocomplete, so browsers could not autofill them.
  const portal = read('src/components/pages/PortalPage.astro');
  assert.ok(!portal.includes('getAttribute("data-outcome") || null'), 'the clear outcome is not turned into null');
  assert.ok(portal.includes('outcome: btn.getAttribute("data-outcome")'), 'the outcome is sent as carried by the button');
  assert.ok(portal.includes('tel.href = "tel:" + lead.phone.replace(/[^0-9+]/g, "");'), 'the lead phone is a tel: link');
  assert.ok(portal.includes('mail.href = "mailto:" + lead.email;'), 'the lead email is a mailto: link');
  assert.ok(portal.includes('if (next) next.focus();'), 'focus moves to the replacement outcome button');
  assert.ok(portal.includes('data-f="businessName" autocomplete="organization"'), 'business name autofills');
  assert.ok(portal.includes('data-f="contactName" autocomplete="name"'), 'contact name autofills');
  assert.ok(portal.includes('data-f="phone" autocomplete="tel"'), 'phone autofills');
  assert.ok(portal.includes('data-ads-f="leadEmail" type="email" autocomplete="email"'), 'lead email autofills');
  assert.ok(portal.includes('data-ads-f="leadPhone" type="tel" autocomplete="tel"'), 'lead phone autofills');
  assert.ok(portal.includes('data-ads-f="websiteUrl" type="text" autocomplete="url"'), 'website autofills');
});

test('the homepage timeline agrees with the FAQ: two to three weeks, not one week', () => {
  // The process heading once said "about a week" while the FAQ and the
  // service pages said "2 to 3 weeks", and the scrub readout counted
  // DAY 0..7 to match. Both locales now count weeks, and the carousel
  // sub no longer claims every frame is a real homepage screenshot:
  // boreal and rive-nord have no carousel image (repo or KV), so their
  // panels render the name/tone fallback while the card still opens the
  // real demo homepage.
  const cases = [
    { locale: en, title: 'two to three weeks', weekLabel: 'WEEK', faqWeeks: '2 to 3 weeks', opens: 'opens the real homepage' },
    { locale: fr, title: 'deux à trois semaines', weekLabel: 'SEMAINE', faqWeeks: '2 à 3 semaines', opens: 'ouvre la page d’accueil réelle' },
  ] as const;
  for (const { locale, title, weekLabel, faqWeeks, opens } of cases) {
    assert.match(locale.home.process.title, new RegExp(title), 'process title states the real timeline');
    assert.equal(locale.home.process.week, weekLabel, 'process readout counts weeks');
    assert.equal('day' in locale.home.process, false, 'no day key left to revive the 7-day readout');
    assert.ok(locale.home.faq.items.some((item) => item.a.includes(faqWeeks)), 'the FAQ states the same timeline');
    assert.match(locale.home.proof.sub, new RegExp(opens), 'carousel sub says the card opens the real homepage');
    assert.doesNotMatch(locale.home.proof.sub, /Every frame is the real homepage|Chaque vignette est la page/, 'carousel sub does not overclaim');
  }
  const home = read('src/components/pages/HomePage.astro');
  assert.ok(home.includes('data-week-readout'), 'the scrub readout is a week readout');
  assert.ok(!home.includes('data-day-readout'), 'no day readout remains');
  assert.ok(!home.includes('Math.round(progress * 7)'), 'no 7-day readout math remains');
});

test('the homepage carousel localizes demo categories and the proof labels punctuate per locale', () => {
  // The carousel printed the raw English category, so the FR homepage
  // showed TRADES / HOSPITALITY / LANDSCAPING under every demo while the
  // catalog already had French labels for each category. The proof
  // section's alt and slider labels hardcoded the French spaced colon,
  // so English screen readers heard "After : Plomberie Leduc".
  const carousel = read('src/components/home/DemoCarousel.astro');
  assert.ok(
    carousel.includes('((t.demos.categories as any)[d.category] ?? d.category)'),
    'carousel category comes from the localized labels',
  );
  assert.equal(carousel.includes('<span>{d.category}</span>'), false, 'no raw English category left');
  assert.equal(fr.demos.categories.Trades, 'Métiers', 'the FR label the carousel now shows');
  const proof = read('src/components/home/ProofSection.astro');
  assert.ok(proof.includes('const colon = fr ? " : " : ": ";'), 'colon spacing follows the locale');
  assert.equal(proof.includes('${c.after} : '), false, 'no hardcoded spaced colon in the after alt');
  const preview = read('src/components/home/HeroPreview.astro');
  assert.ok(preview.includes('fetchpriority="high"'), 'the hero still paints at high priority');
});

test('the homepage FAQ states the Launch page range and the FR copy uses the plural of "frais"', () => {
  // The $89.99/mo answer once said "a custom 1-page site" while the
  // pricing page says Launch is 1 to 5 pages; the FAQ understated the
  // plan. "Frais" is a plural-only noun: the FR hero lead said "Un seul
  // frais mensuel" and the updates FAQ "dans votre frais mensuel".
  assert.ok(
    en.home.faq.items.some((item) => item.a.includes('a custom site of 1 to 5 pages')),
    'the EN FAQ states the Launch page range',
  );
  assert.ok(
    fr.home.faq.items.some((item) => item.a.includes('un site sur mesure de 1 à 5 pages')),
    'the FR FAQ states the Launch page range',
  );
  assert.equal(fr.home.hero.leadStrong, 'Un seul paiement mensuel.', 'the FR hero lead avoids the singular "frais"');
  assert.ok(
    fr.home.faq.items.some((item) => item.a.includes('incluses dans vos frais mensuels')),
    'the FR updates FAQ uses the plural "frais"',
  );
  const frHome = JSON.stringify(fr.home);
  for (const bad of ['Un seul frais', 'votre frais', 'un frais ', 'le frais ', 'Aucun frais']) {
    assert.equal(frHome.includes(bad), false, `home FR has no "${bad}" left`);
  }
  // The FAQ eyebrow key was dead: the FAQ section renders no eyebrow.
  assert.equal('eyebrow' in en.home.faq, false, 'no dead FAQ eyebrow key in EN');
  assert.equal('eyebrow' in fr.home.faq, false, 'no dead FAQ eyebrow key in FR');
  // The craft collage label is localized in both dictionaries.
  assert.equal(en.home.craft.collageAlt, 'Craft collage', 'the EN collage label');
  assert.equal(fr.home.craft.collageAlt, 'Collage artisanal', 'the FR collage label');
});

test('the pricing cart button meets the 44px touch target', () => {
  // The add-to-cart button is the conversion control on every pricing
  // card (plans, bundles, Ads Pack, AI, add-ons), and the site's own
  // minimum touch target is 44px (EscapeHatch, portal buttons,
  // carousel nav). At 36px it was the smallest tap target on the page.
  const btn = read('src/components/pricing/CartButton.astro');
  const at = btn.indexOf('.cart-btn {');
  assert.ok(at > 0, 'the cart button rule exists');
  const block = btn.slice(at, btn.indexOf('}', at));
  assert.match(block, /width:\s*44px/, 'the cart button is 44px wide');
  assert.match(block, /height:\s*44px/, 'the cart button is 44px tall');
});

test('the cart drawer controls meet the 44px touch target', () => {
  // The rest of the cart's controls sat below the site's 44px minimum:
  // the header cart button (40px), the drawer close (36px), the per-item
  // remove (28px), the empty-cart pill (~35px) and the conflict popup
  // close (32px) — live-measured on webao.ca 2026-11-15. The conflict
  // title also needs 60px of right clearance so it cannot run under
  // the wider close button (44px + 16px from the edge).
  const layout = read('src/layouts/BaseLayout.astro');
  const rule = (selector: string): string => {
    const at = layout.indexOf(selector);
    assert.ok(at > 0, `${selector} rule exists`);
    return layout.slice(at, layout.indexOf('}', at));
  };
  for (const selector of ['.header-cart-btn {', '.cart-drawer-close {', ':global(.cart-item-remove) {', '.cart-conflict-close {']) {
    const block = rule(selector);
    assert.match(block, /width:\s*44px/, `${selector} is 44px wide`);
    assert.match(block, /height:\s*44px/, `${selector} is 44px tall`);
  }
  const emptyAll = rule('.cart-empty-all {');
  assert.match(emptyAll, /min-height:\s*44px/, 'the empty-cart pill is at least 44px tall');
  const title = rule('.cart-conflict-title {');
  assert.match(title, /margin:\s*0 60px 8px 0/, 'the conflict title clears the close button');
});

test('hidden cart chrome stays hidden, conflict buttons wrap, and the empty-cart starter states the catalog price', () => {
  // The badge, drawer and toast all carry the hidden attribute, but their
  // base rules set display (inline-flex / flex), and an author display
  // rule beats the browser's built-in [hidden] display: none — so the
  // closed drawer stayed in the tab order (live-verified 2026-12-09:
  // its close button and starter buttons were Tabs 151–153 with the
  // drawer closed, the toast's button Tab 154), and the empty cart
  // showed a "0" badge on the header cart button. The [hidden] rules
  // below restore hidden as the source of truth, same pattern as the
  // Dec 3 .to-top fix and the existing .cart-conflict[hidden] rule.
  const layout = read('src/layouts/BaseLayout.astro');
  for (const selector of ['.header-cart-count[hidden]', '.cart-drawer[hidden]', '.cart-toast[hidden]']) {
    const at = layout.indexOf(selector);
    assert.ok(at > 0, `${selector} rule exists`);
    assert.match(layout.slice(at, layout.indexOf('}', at)), /display:\s*none/, `${selector} is not displayed`);
  }
  // The conflict popup's fix buttons are plain .btn, and .btn's nowrap +
  // overflow: clip cut the FR "Retirer Ads Packages (Meta + Google) et
  // passer à annuel" off at both edges (live-verified 2026-12-09, it
  // read "etirer… …passer à annue"). The buttons now wrap like the
  // pricing CTAs' [data-cta-label] does.
  const actionsAt = layout.indexOf(':global(.cart-conflict-actions .btn) {');
  assert.ok(actionsAt > 0, 'the conflict actions button rule exists');
  const actionsBlock = layout.slice(actionsAt, layout.indexOf('}', actionsAt));
  assert.match(actionsBlock, /white-space:\s*normal/, 'conflict buttons wrap');
  assert.match(actionsBlock, /line-height:\s*1\.35/, 'wrapped conflict buttons keep readable leading');
  // The empty-drawer starter line hardcoded the Grow price in the i18n
  // string ("C$149.99/mo"), so a Grow price change would have left the
  // line stale while the button beside it already read the catalog.
  // The strings now carry a {price} template the drawer fills from the
  // catalog (asserted rendered in tests/cart-ui.test.ts).
  assert.equal(en.cart.emptyStarter, 'Most small businesses start with Grow ({price}).', 'EN starter is a price template');
  assert.equal(fr.cart.emptyStarter, 'La plupart des petites entreprises commencent avec Grow ({price}).', 'FR starter is a price template');
  const ui = read('src/lib/cart-ui.ts');
  assert.ok(ui.includes('starter.replace(\n      "{price}",'), 'the drawer fills the starter price');
  assert.ok(ui.includes('formatMoney(growMonth, fmt) + intervalSuffix(doc, "month")'), 'the starter price is the catalog Grow monthly price');
  // The toast's fade must survive the [hidden] fix: hideAddedToast waits
  // out the 0.25s fade before flipping hidden, and a fresh toast clears
  // the pending hide so it is never hidden by the last one.
  assert.ok(ui.includes('setTimeout(() => {\n    toast.hidden = true;\n  }, 250)'), 'the toast hide waits out its fade');
  assert.ok(ui.includes('if (toastHideTimer) {\n    clearTimeout(toastHideTimer);'), 'a fresh toast clears the pending hide');
});

test('the conflict popup close button is labelled Close, not Close cart', () => {  // The popup is a dialog, not the cart: its close button used to carry
  // the drawer's "Close cart" / "Fermer le panier" label, so a screen
  // reader announced the wrong thing when the popup was open. The
  // generic Close label lives in t.common, in both locales.
  const layout = read('src/layouts/BaseLayout.astro');
  const at = layout.indexOf('data-cart-conflict-close');
  assert.ok(at > 0, 'the conflict close button exists');
  const block = layout.slice(at, layout.indexOf('>', at));
  assert.match(block, /t\.common\.close/, 'the conflict close button uses the generic Close label');
  assert.doesNotMatch(block, /t\.cart\.close/, 'the conflict close button does not say Close cart');
  assert.equal(en.common.close, 'Close', 'the EN Close label');
  assert.equal(fr.common.close, 'Fermer', 'the FR Close label');
  // The drawer close button keeps its own label.
  const drawerAt = layout.indexOf('data-cart-close');
  assert.ok(drawerAt > 0, 'the drawer close button exists');
  assert.match(layout.slice(drawerAt, layout.indexOf('>', drawerAt)), /t\.cart\.close/);
});

test('a failed payment load puts focus on the retry button', () => {
  // The failure message is announced through the status line, but a
  // keyboard user had to tab to reach the retry button; the button is
  // the recovery action, so focus moves onto it when it appears.
  const page = read('src/components/pages/CheckoutPage.astro');
  const at = page.indexOf("btn.addEventListener('click', () => location.reload());");
  assert.ok(at > 0, 'the retry button exists');
  const block = page.slice(at, page.indexOf('}', at));
  assert.match(block, /btn\.focus\(\)/, 'the retry button takes focus');
});

test('an empty cart shows its message once on the checkout page', () => {
  // The empty message used to render twice on /checkout and /fr/checkout:
  // once in the summary slot (renderItems) and once in the payment box
  // (the loading line) — live-verified on webao.ca 2026-11-15. The
  // empty branch now hides the payment box instead of printing it again.
  const page = read('src/components/pages/CheckoutPage.astro');
  const at = page.indexOf('if (cartItems.length === 0) {');
  assert.ok(at > 0, 'the empty-cart branch exists');
  const block = page.slice(at, page.indexOf('return;', at));
  assert.match(block, /stripe-checkout/, 'the branch touches the payment box');
  assert.match(block, /\.hidden = true/, 'the branch hides the payment box');
  assert.doesNotMatch(block, /checkoutEmpty/, 'the branch does not print the message again');
});

test('the checkout page drops malformed cart entries and its edit link is 44px', () => {
  // The checkout script read the stored cart raw: one malformed entry
  // (stale storage) rendered a NaN total or sent an undefined key to the
  // session API. Entries are now validated and deduped like readCart does.
  const page = read('src/components/pages/CheckoutPage.astro');
  assert.match(page, /typeof i\.key === 'string'/, 'entries need a string key');
  assert.match(page, /Number\.isFinite\(Number\(i\.priceCents\)\)/, 'entries need a finite price');
  assert.match(page, /seen\.has\(i\.key\)/, 'duplicate keys are dropped');
  // The "Edit" link back to the start page was an 11px-tall target.
  assert.match(page, /\.checkout-edit \{[^}]*min-height: 44px/, 'the edit link meets the 44px touch target');
});

test('the add-on rows keep the cart button on the name row', () => {
  // The add-on row grid had three columns for four children (number,
  // name, price, cart button), so the button wrapped onto a second row
  // under the row number on every add-on row, desktop and mobile alike.
  const list = read('src/components/pricing/AddonList.astro');
  // The noscript block has its own .addon-reveal-inner rule first, so
  // match the main rule by its position: relative opener.
  assert.match(
    list,
    /\.addon-reveal-inner \{\s*position: relative;[^}]*grid-template-columns:\s*auto 1fr auto auto/,
    'the row grid has a fourth column for the cart button',
  );
});

test('the terms search hides sections left with no matching note', () => {
  // Filtering used to hide the notes but leave every section heading
  // standing: searching "cancel" left "Plans", "Features & services",
  // "Bundles" and "Add-ons" as empty headings (live-verified on
  // webao.ca/terms and /fr/conditions 2026-11-17). A filtered view now
  // hides a section when none of its notes is visible, and clearing the
  // search brings every section back.
  const page = read('src/components/pages/TermsPage.astro');
  assert.ok(page.includes('querySelectorAll("[data-term-section]")'), 'the script collects the sections');
  assert.match(page, /sections\[s\]\.hidden = !anyVisible/, 'a section hides when no note in it is visible');
  assert.match(page, /for \(var s = 0; s < sections\.length; s\+\+\) sections\[s\]\.hidden = false/, 'clearing the search restores every section');
});

test('the terms search controls meet the 44px touch target', () => {
  // The search clear button (30px) and the prev/next buttons (34px)
  // sat below the site's 44px minimum touch target (EscapeHatch,
  // portal buttons, carousel nav, pricing cart button) — live-measured
  // on webao.ca/terms 2026-11-17 (32px rendered). The input grows its
  // padding so the 44px clear button fits inside it, and the browser's
  // own search cancel button is hidden: it used to appear next to ours
  // while typing, two x's side by side.
  const page = read('src/components/pages/TermsPage.astro');
  const rule = (selector: string): string => {
    const at = page.indexOf(selector);
    assert.ok(at > 0, `${selector} rule exists`);
    return page.slice(at, page.indexOf('}', at));
  };
  for (const selector of ['.search-clear {', '.search-nav {']) {
    const block = rule(selector);
    assert.match(block, /width:\s*44px/, `${selector} is 44px wide`);
    assert.match(block, /height:\s*44px/, `${selector} is 44px tall`);
  }
  const input = rule('.search-field input {');
  assert.match(input, /padding:\s*14px 56px 14px 40px/, 'the input clears the 44px clear button');
  assert.match(page, /::-webkit-search-cancel-button/, 'the native search cancel button is hidden');
});

test('the terms search clear button stays hidden until there is text to clear', () => {
  // The clear button carries the `hidden` attribute until the first
  // keystroke, but its rule sets display: grid, which beats the
  // browser's built-in [hidden] display: none — so the x sat inside
  // the empty search field on every load (live-verified on
  // webao.ca/terms and /fr/conditions 2026-11-29). The [hidden] rule
  // below restores the hiding; the script already toggles the
  // attribute on input and on clear.
  const page = read('src/components/pages/TermsPage.astro');
  assert.match(page, /\.search-clear\[hidden\]\s*\{[^}]*display:\s*none/, 'a hidden clear button is not rendered');
  assert.match(page, /clearBtn\.hidden = input\.value\.length === 0/, 'the button shows whenever the field holds text');
});

test('the terms search shortcut survives client-side navigation', () => {
  // The "/" handler was registered once behind a window flag, keeping the
  // first page's input in its closure: after EN terms -> FR conditions via
  // the language switcher, "/" focused a detached element and the French
  // search never took focus (live-verified 2026-12-11). The handler is now
  // replaced on every init and stays inert when its input left the page.
  // The TOC also stops offering sections the search hid, and its links
  // meet the 44px touch target (live-measured ~36px).
  const page = read('src/components/pages/TermsPage.astro');
  assert.equal(page.includes('__webaoTermsKeys'), false, 'no once-only key handler guard');
  assert.match(page, /removeEventListener\("keydown", window\.__webaoTermsKeyHandler\)/, 'the old handler is removed before re-adding');
  assert.match(page, /if \(!document\.contains\(input\)\) return;/, 'the handler is inert off the terms page');
  assert.match(page, /tocLinks\[t\]\.parentElement\.hidden = !\!\(tocSection && tocSection\.hidden\)/, 'filtered sections leave the TOC');
  assert.match(page, /tocLinks\[t\]\.parentElement\.hidden = false/, 'clearing restores the TOC');
  for (const selector of ['.toc a {', '.toc-compact a {']) {
    const at = page.indexOf(selector);
    assert.ok(at > 0, `${selector} rule exists`);
    assert.match(page.slice(at, page.indexOf('}', at)), /min-height:\s*44px/, `${selector} is 44px tall`);
  }
});

test('the terms search folds apostrophe and dash variants', () => {
  // The notes mix curly and straight apostrophes, but norm() folded only
  // accents: on webao.ca/fr/conditions, "s'occupe" (straight, what a
  // keyboard types) found nothing while "s\u2019occupe" found note 15
  // (live-verified 2026-12-23). Both norm() copies (frontmatter and
  // runtime script) now fold apostrophe and dash variants, and the
  // highlight pattern marks either form. The announcement also gains a
  // singular form ("1 r\u00e9sultats trouv\u00e9s" was announced for one match),
  // a compositionend search covers IME/dead-key input, and the input
  // text is 16px so iOS Safari does not zoom the page on focus.
  const page = read('src/components/pages/TermsPage.astro');
  const folds = page.split(".replace(/[\\u2018\\u2019\\u02bc`\\u00b4]/g").length - 1;
  assert.equal(folds, 2, 'both norm() copies fold apostrophe variants');
  assert.ok(page.includes('return "[\'\\u2018\\u2019]"'), 'highlight marks either apostrophe form');
  assert.ok(page.includes('return "[-\\u2013\\u2014]"'), 'highlight marks either dash form');
  assert.match(page, /total === 1 \? msgAnnouncedOne\.textContent/, 'one match announces in the singular');
  assert.match(page, /addEventListener\("compositionend"/, 'composition input still searches');
  const input = page.slice(page.indexOf('.search-field input {'));
  assert.match(input.slice(0, input.indexOf('}')), /font-size:\s*1rem/, 'input text is 16px');
});

test('the demos catalog controls survive navigation and clear every filter', () => {
  // Live-verified 2026-12-20 on webao.ca/demos: Quick Look opened on
  // first load but not after Pricing -> Demos via client-side
  // navigation (its script evaluated once and never re-init the fresh
  // modal node); the shortlist row showed its Continue link with an
  // empty shortlist (display:flex beat hidden); Clear search left the
  // favorites-only filter on, so the grid stayed empty; filter chips
  // measured 34-35px, under the 44px touch target; clicking Next in
  // Quick Look moved focus to the close button.
  const quickLook = read('src/components/demos/QuickLook.astro');
  assert.ok(quickLook.includes('function initQuickLook()'), 'quick look init is a named function');
  assert.ok(
    quickLook.includes('document.addEventListener("astro:page-load", initQuickLook)'),
    'quick look re-inits on client-side navigation',
  );
  assert.match(quickLook, /if \(!modal\.isConnected\) return;/, 'a detached modal stays inert');
  assert.ok(quickLook.includes('open(trigger, false)'), 'stepping does not steal focus');
  assert.ok(quickLook.includes('if (moveFocus) closeBtn?.focus();'), 'only opening moves focus');
  const page = read('src/components/pages/DemosPage.astro');
  assert.ok(page.includes('.shortlist-status[hidden]'), 'the shortlist row stays hidden while empty');
  assert.match(page, /onlyFavorites = false;/, 'clear resets the favorites filter');
  assert.ok(page.includes('data-count aria-live="polite"'), 'the result count is announced');
  assert.match(page, /\.chip \{[^}]*min-height:44px/, 'filter chips meet the 44px touch target');
  assert.equal(page.includes(' — ${t.demos.viewDemo'), false, 'no em dash in the card aria-label');
});
