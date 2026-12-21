// Client cart flow, exercised against the same DOM hooks the layout renders
// (see the drawer markup and `CartButton` in the .astro sources). jsdom runs
// the real module — no re-implementation of the logic under test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { STORAGE_KEY, cartKey, type CartItem } from '../src/lib/cart';
import { priceCentsFor } from '../src/lib/cart-catalog';
import {
  BILLING_KEY,
  applyBilling,
  formatMoney,
  moneyFormat,
  initCart,
  intervalSuffix,
  refresh,
} from '../src/lib/cart-ui';

const drawerAttrs = (over: Record<string, string> = {}) =>
  Object.entries({
    'data-label-open': 'Open cart',
    'data-label-add': 'Add {name} to cart',
    'data-label-remove': 'Remove {name} from cart',
    'data-label-empty-all': 'Empty cart',
    'data-label-empty-confirm': 'Confirm',
    'data-empty-title': 'Your cart is empty.',
    'data-empty-hint': 'Add items from the pricing page.',
    'data-empty-starter': 'Most small businesses start with Grow ({price}).',
    'data-empty-add-grow': 'Add Grow to cart',
    'data-empty-browse-demos': 'Browse 47 demos',
    'data-demos-path': '/demos',
    'data-suffix-month': '/mo',
    'data-suffix-year': '/yr',
    'data-suffix-one-time': ' one-time',
    'data-money-prefix': 'C$',
    'data-money-suffix': '',
    'data-money-decimal': '.',
    ...over,
  })
    .map(([key, value]) => `${key}="${value}"`)
    .join(' ');

/** jsdom cannot navigate; ignore that one message, keep everything else. */
function quietConsole() {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error: Error) => {
    if (!/Not implemented: navigation/.test(error.message)) throw error;
  });
  return virtualConsole;
}

/** Mirrors BaseLayout's header button, drawer and the pricing page buttons. */
function fixture(options: { french?: boolean; cart?: CartItem[] } = {}) {
  const attrs = options.french
    ? drawerAttrs({
        'data-suffix-month': '/mois',
        'data-suffix-year': '/an',
        'data-suffix-one-time': ' unique',
        'data-money-prefix': '',
        'data-money-suffix': '\u00a0$',
        'data-money-decimal': ',',
      })
    : drawerAttrs();
  const dom = new JSDOM(
    `<!doctype html><html><body>
      <header>
        <button type="button" class="header-cart-btn" data-cart-open aria-label="Open cart">
          <span class="header-cart-count" data-cart-count hidden>0</span>
        </button>
      </header>
      <main>
        <div class="billing-toggle" data-billing-toggle>
          <button type="button" class="billing-opt is-active" data-billing-opt="month" aria-pressed="true">Monthly</button>
          <button type="button" class="billing-opt" data-billing-opt="year" aria-pressed="false">Yearly</button>
        </div>
        <button type="button" class="cart-btn" data-cart-btn data-key="launch-month" data-product="launch"
          data-name="Launch" data-price-cents="8999" data-interval="month" data-type="plan" data-price-year="89990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="grow-month" data-product="grow"
          data-name="Grow" data-price-cents="14999" data-interval="month" data-type="plan" data-price-year="149990"></button>
        <button type="button" class="btn btn--primary pcard-cta" data-cart-btn data-key="grow-month" data-product="grow"
          data-name="Grow" data-price-cents="14999" data-interval="month" data-type="plan" data-price-year="149990">
          <span data-cta-label data-month="Choose Grow · C$149.99/mo →" data-year="Choose Grow · C$1,499.90/yr →" data-added="✓ Grow in your cart">Choose Grow · C$149.99/mo →</span>
        </button>
        <button type="button" class="cart-btn" data-cart-btn data-key="scale-month" data-product="scale"
          data-name="Scale" data-price-cents="34999" data-interval="month" data-type="plan" data-price-year="349990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="quotephoto-month" data-product="quotephoto"
          data-name="Quote Photo Upload" data-price-cents="999" data-interval="month" data-type="addon" data-price-year="9990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="ads-pack-month" data-product="ads-pack"
          data-name="Ads Pack" data-price-cents="64999" data-interval="month" data-type="addon"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="ads-meta-month" data-product="ads-meta"
          data-name="Meta" data-price-cents="64999" data-interval="month" data-type="addon"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="ads-starter-month" data-product="ads-starter"
          data-name="Starter test" data-price-cents="39999" data-interval="month" data-type="addon"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="ads-both-month" data-product="ads-both"
          data-name="Meta + Google" data-price-cents="99999" data-interval="month" data-type="addon"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="lead-pack-month" data-product="lead-pack"
          data-name="Lead Pack" data-price-cents="49999" data-interval="month" data-type="bundle" data-price-year="499990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="visibility-pack-month" data-product="visibility-pack"
          data-name="Visibility Pack" data-price-cents="34999" data-interval="month" data-type="bundle" data-price-year="349990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="growth-bundle-month" data-product="growth-bundle"
          data-name="Growth Bundle" data-price-cents="54999" data-interval="month" data-type="bundle" data-price-year="549990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="growth-engine-month" data-product="growth-engine"
          data-name="Growth Engine" data-price-cents="89999" data-interval="month" data-type="bundle"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="seo-blog-month" data-product="seo-blog"
          data-name="Weekly SEO Blog" data-price-cents="2999" data-interval="month" data-type="addon" data-price-year="29990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="ai-pack-month" data-product="ai-pack"
          data-name="AI Pack" data-price-cents="39999" data-interval="month" data-type="bundle" data-price-year="399990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="localseo-month" data-product="localseo"
          data-name="Local SEO Management" data-price-cents="15999" data-interval="month" data-type="addon" data-price-year="159990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="review-month" data-product="review"
          data-name="Review Generation Engine" data-price-cents="34999" data-interval="month" data-type="addon" data-price-year="349990"></button>
        <button type="button" class="cart-btn" data-cart-btn data-key="extrapage-one-time" data-product="extrapage"
          data-name="Extra Page" data-price-cents="1499" data-interval="one-time" data-type="addon"></button>
      </main>
      <div class="cart-overlay" data-cart-overlay hidden></div>
      <aside class="cart-drawer" ${attrs} data-cart-drawer hidden>
        <div class="cart-drawer-header">
          <h2 class="cart-drawer-title">Your cart</h2>
          <button type="button" class="cart-drawer-close" data-cart-close aria-label="Close cart">×</button>
        </div>
        <div class="cart-drawer-scroll">
          <div class="cart-drawer-items" data-cart-items><div class="cart-drawer-empty">Your cart is empty.</div></div>
          <button type="button" class="cart-empty-all" data-cart-empty-all hidden>Empty cart</button>
          <div class="cart-pack-suggest" data-pack-suggest data-pack-suggest-template="Local SEO + Reviews cost {combined}. The Lead Pack covers both, plus the Online Receptionist, for {pack}, {value} of services, saving you {save}." data-pack-name="Lead Pack" hidden>
            <p data-pack-suggest-text></p>
            <button type="button" data-pack-switch>Switch to Lead Pack</button>
          </div>
        </div>
        <div class="cart-drawer-footer">
          <strong data-cart-total>C$0.00</strong>
          <a href="/checkout" class="cart-drawer-checkout" data-cart-checkout aria-disabled="true">Checkout</a>
        </div>
      </aside>
      <div class="cart-toast" data-cart-toast data-added-toast="Added {name} to cart" role="status" hidden>
        <span data-cart-toast-text></span>
        <button type="button" data-cart-open>Checkout →</button>
      </div>
      <div class="cart-conflict-overlay" data-cart-conflict-overlay hidden></div>
      <div class="cart-conflict" data-cart-conflict role="dialog" aria-modal="true" hidden
        data-title="That doesn't go together"
        data-msg-included="{item} is already included in {plan}."
        data-msg-not-available="{item} isn't available with {plan}."
        data-msg-bundle-component="{bundle} already includes {item}."
        data-msg-bundle-overlap="{first} and {second} both include the Review Generation Engine."
        data-msg-ads-two="You can only have one Ads option at a time."
        data-two-plans="Only one website plan can be bought at a time."
        data-msg-ai-pack="The AI Pack already includes {item}."
        data-msg-monthly-only-add="{item} is monthly only, but your cart is yearly."
        data-msg-yearly-blocked="Yearly billing isn't available with {items}. They're monthly only."
        data-msg-plan-switch="Switching to {plan} doesn't work with {items}."
        data-msg-mixed="Monthly and yearly items can't be paid together. Pick one billing term in your cart."
        data-fix-remove="Remove {item}"
        data-fix-replace="Replace {old} with {new}"
        data-fix-switch-plan="Switch to {plan} and add it"
        data-fix-switch-monthly="Switch everything to monthly"
        data-fix-switch-yearly="Remove {items} and switch to yearly"
        data-fix-switch-remove="Switch and remove {items}"
        data-keep-plan="Keep {plan}"
        data-keep-item="Keep {item}"
        data-keep-as-is="Keep as is"
        data-dont-add="Don't add it">
        <h2 data-cart-conflict-title></h2>
        <p data-cart-conflict-message></p>
        <div data-cart-conflict-actions></div>
        <button type="button" data-cart-conflict-close aria-label="Close cart">×</button>
      </div>
    </body></html>`,
    {
      url: 'https://webao.ca/pricing',
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      virtualConsole: quietConsole(),
    },
  );
  const doc = dom.window.document;
  if (options.cart) dom.window.localStorage.setItem(STORAGE_KEY, JSON.stringify(options.cart));
  initCart(doc);
  const cart = () => JSON.parse(dom.window.localStorage.getItem(STORAGE_KEY) ?? '[]') as CartItem[];
  const click = (el: Element | null) => {
    assert.ok(el, 'expected element to click');
    const event = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true });
    el!.dispatchEvent(event);
    return event;
  };
  const button = (product: string) => doc.querySelector<HTMLElement>(`[data-cart-btn][data-product="${product}"]`);
  const conflict = () => doc.querySelector<HTMLElement>('[data-cart-conflict]')!;
  const conflictMessage = () =>
    doc.querySelector<HTMLElement>('[data-cart-conflict-message]')!.textContent ?? '';
  const conflictButtons = () =>
    [...doc.querySelectorAll<HTMLElement>('[data-cart-conflict-actions] button')].map((b) => b.textContent ?? '');
  const clickConflictButton = (label: string) => {
    const btn = [...doc.querySelectorAll<HTMLElement>('[data-cart-conflict-actions] button')].find(
      (b) => b.textContent === label,
    );
    click(btn ?? null);
  };
  return { dom, doc, window: dom.window, cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, close: () => dom.window.close() };
}

test('an empty cart renders the localized empty state', () => {
  const { doc, window, cart } = fixture();
  assert.equal(doc.querySelector('[data-cart-count]')!.hidden, true);
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /Your cart is empty\./);
  // #74: the empty drawer is a quick starter, not a void.
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /Most small businesses start with Grow \(C\$149\.99\/mo\)\./);
  // The starter line's price comes from the catalog too, not a literal in
  // the i18n string: the template carries {price} and the drawer fills it
  // from the catalog, so a Grow price change cannot leave the line stale.
  const expectedStarter = `Most small businesses start with Grow (${formatMoney(priceCentsFor('grow', 'month') ?? 0, moneyFormat(doc))}${intervalSuffix(doc, 'month')}).`;
  assert.ok((doc.querySelector('[data-cart-items]')!.textContent ?? '').includes(expectedStarter), 'the starter line states the catalog Grow price');
  assert.equal(doc.querySelector('[data-cart-items] [data-cart-btn][data-product="grow"]')?.textContent, 'Add Grow to cart');
  // The starter button's prices come from the catalog: a Grow price change
  // used to leave the drawer adding Grow at the old price while the
  // pricing page showed the new one.
  const growBtn = doc.querySelector('[data-cart-items] [data-cart-btn][data-product="grow"]');
  assert.equal(growBtn?.getAttribute('data-price-cents'), String(priceCentsFor('grow', 'month')));
  assert.equal(growBtn?.getAttribute('data-price-year'), String(priceCentsFor('grow', 'year')));
  assert.equal(doc.querySelector('[data-cart-items] .cart-empty-starter a')?.getAttribute('href'), '/demos');
  assert.equal(doc.querySelector('[data-cart-total]')!.textContent, 'C$0.00');
  assert.equal(doc.querySelector('[data-cart-checkout]')!.getAttribute('aria-disabled'), 'true');
  assert.equal(cart().length, 0);
  window.close();
});

test('plan CTA label follows cart state and billing term', () => {
  const { doc, click, window } = fixture();
  const cta = doc.querySelector<HTMLElement>('.pcard-cta [data-cta-label]')!;
  const ctaBtn = doc.querySelector<HTMLElement>('.pcard-cta')!;
  assert.equal(cta.textContent, 'Choose Grow · C$149.99/mo →');
  click(ctaBtn);
  assert.equal(cta.textContent, '✓ Grow in your cart');
  click(ctaBtn);
  assert.equal(cta.textContent, 'Choose Grow · C$149.99/mo →');
  click(doc.querySelector('[data-billing-opt="year"]'));
  assert.equal(cta.textContent, 'Choose Grow · C$1,499.90/yr →');
  click(ctaBtn);
  assert.equal(cta.textContent, '✓ Grow in your cart');
  window.close();
});

test('clicking a plan button adds it, again removes it', () => {
  const { doc, click, button, cart } = fixture();
  click(button('launch'));
  assert.deepEqual(cart().map((i) => [i.key, i.priceCents, i.interval, i.type]), [['launch-month', 8999, 'month', 'plan']]);
  assert.equal(button('launch')!.classList.contains('is-added'), true);
  assert.equal(button('launch')!.getAttribute('aria-label'), 'Remove Launch from cart');
  assert.equal(doc.querySelector('[data-cart-count]')!.textContent, '1');
  assert.equal(doc.querySelector('[data-cart-count]')!.hidden, false);
  assert.equal(doc.querySelector('[data-cart-total]')!.textContent, 'C$89.99/mo');
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /Launch/);
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /C\$89\.99\/mo/);

  click(button('launch'));
  assert.deepEqual(cart(), []);
  assert.equal(button('launch')!.classList.contains('is-added'), false);
  assert.equal(doc.querySelector('[data-cart-count]')!.hidden, true);
});

test('only one plan at a time, add-ons stack, totals add up', () => {
  const { doc, click, button, cart } = fixture();
  click(button('launch'));
  click(button('grow'));
  assert.deepEqual(cart().map((i) => i.key), ['grow-month']);
  assert.equal(button('launch')!.classList.contains('is-added'), false);
  click(button('review'));
  click(button('extrapage'));
  assert.deepEqual(cart().map((i) => i.key), ['grow-month', 'review-month', 'extrapage-one-time']);
  assert.equal(doc.querySelector('[data-cart-total]')!.textContent, 'C$514.97');
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /C\$14\.99 one-time/);
  assert.equal(doc.querySelector('[data-cart-count]')!.textContent, '3');
});

test('the yearly toggle prices every recurring item, one-time items untouched', () => {
  const { doc, click, button, cart, window } = fixture();
  click(button('launch'));
  click(button('review'));
  click(button('extrapage'));
  click(doc.querySelector('[data-billing-opt="year"]'));

  assert.equal(window.localStorage.getItem(BILLING_KEY), 'year');
  assert.deepEqual(cart().map((i) => [i.key, i.priceCents]), [
    ['launch-year', 89990],
    ['review-year', 349990],
    ['extrapage-one-time', 1499],
  ]);
  assert.equal(doc.querySelector('[data-billing-opt="year"]')!.getAttribute('aria-pressed'), 'true');
  assert.equal(doc.querySelector('[data-billing-opt="year"]')!.classList.contains('is-active'), true);
  assert.equal(doc.querySelector('[data-billing-opt="month"]')!.classList.contains('is-active'), false);
  assert.equal(button('launch')!.classList.contains('is-added'), true, 'the yearly button stays marked');
  assert.equal(doc.querySelector('[data-cart-total]')!.textContent, 'C$4,414.79');
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /C\$899\.90\/yr/);

  // A button clicked while yearly adds the yearly price, and plans still
  // replace each other.
  click(button('grow'));
  assert.deepEqual(cart().map((i) => i.key), ['review-year', 'extrapage-one-time', 'grow-year']);
  assert.equal(button('launch')!.classList.contains('is-added'), false);
  assert.equal(button('grow')!.classList.contains('is-added'), true);

  // Switching back restores monthly prices.
  click(doc.querySelector('[data-billing-opt="month"]'));
  assert.deepEqual(cart().map((i) => [i.key, i.priceCents]), [
    ['review-month', 34999],
    ['extrapage-one-time', 1499],
    ['grow-month', 14999],
  ]);
  assert.equal(window.localStorage.getItem(BILLING_KEY), 'month');
});

test('a persisted billing term is honoured on load', () => {
  const { doc, button, click, cart, window } = fixture();
  window.localStorage.setItem(BILLING_KEY, 'year');
  refresh(doc);
  assert.equal(doc.querySelector('[data-billing-opt="year"]')!.classList.contains('is-active'), true);
  click(button('launch'));
  assert.deepEqual(cart().map((i) => [i.key, i.priceCents]), [['launch-year', 89990]]);
});

test('drawer opens from the header, closes with Escape, the overlay and the close button', async () => {
  const { doc, window, click } = fixture();
  const drawer = doc.querySelector<HTMLElement>('[data-cart-drawer]')!;
  const overlay = doc.querySelector<HTMLElement>('[data-cart-overlay]')!;

  click(doc.querySelector('[data-cart-open]'));
  assert.equal(drawer.hidden, false);
  assert.equal(overlay.hidden, false);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(drawer.classList.contains('is-open'), true);
  assert.equal(doc.body.style.overflow, 'hidden');

  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(drawer.classList.contains('is-open'), false);
  assert.equal(doc.body.style.overflow, '');
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(drawer.hidden, true);

  click(doc.querySelector('[data-cart-open]'));
  click(doc.querySelector('[data-cart-close]'));
  assert.equal(drawer.classList.contains('is-open'), false);

  click(doc.querySelector('[data-cart-open]'));
  click(overlay);
  assert.equal(drawer.classList.contains('is-open'), false);
  window.close();
});

test('Escape with the drawer closed does not steal focus back to the opener', async () => {
  const { doc, window, click, button } = fixture();
  const openBtn = doc.querySelector<HTMLElement>('[data-cart-open]')!;

  openBtn.focus();
  click(openBtn);
  await new Promise((resolve) => setTimeout(resolve, 20));
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(doc.activeElement, openBtn, 'closing returns focus to the opener');

  // Visitor moves on: focus lands on a pricing button.
  const launchBtn = button('launch')!;
  launchBtn.focus();
  assert.equal(doc.activeElement, launchBtn);

  // A later Escape, with the drawer closed, must leave focus alone.
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(doc.activeElement, launchBtn, 'Escape on a closed drawer steals no focus');
  window.close();
});

test('removing an item from the drawer updates buttons, badge and total', () => {
  const { doc, click, button, cart, window } = fixture();
  click(button('launch'));
  click(button('review'));
  click(doc.querySelector('[data-cart-open]'));
  const remove = doc.querySelector<HTMLElement>('[data-remove-key="launch-month"]');
  click(remove);
  assert.deepEqual(cart().map((i) => i.key), ['review-month']);
  assert.equal(doc.querySelector('[data-cart-count]')!.textContent, '1');
  assert.equal(button('launch')!.classList.contains('is-added'), false);
  assert.equal(doc.querySelector('[data-cart-total]')!.textContent, 'C$349.99/mo');
  window.close();
});

test('drawer remove buttons carry a minus icon and the empty-cart button shows with items', () => {
  const { doc, click, button, window } = fixture();
  click(button('launch'));
  const remove = doc.querySelector<HTMLElement>('[data-remove-key="launch-month"]');
  assert.ok(remove);
  assert.match(remove.innerHTML, /M3\.5 8h9/);
  const emptyAll = doc.querySelector<HTMLElement>('[data-cart-empty-all]');
  assert.ok(emptyAll);
  assert.equal(emptyAll.hidden, false);
  assert.equal(emptyAll.textContent, 'Empty cart');
  assert.equal(emptyAll.parentElement?.classList.contains('cart-drawer-scroll'), true);
  assert.equal(emptyAll.previousElementSibling?.hasAttribute('data-cart-items'), true);
  assert.equal(doc.querySelector('.cart-drawer-footer [data-cart-empty-all]'), null);
  window.close();
});

test('empty cart button needs a confirm click, then clears everything', () => {
  const { doc, click, button, cart, window } = fixture();
  click(button('launch'));
  click(button('review'));
  const emptyAll = doc.querySelector<HTMLElement>('[data-cart-empty-all]');
  assert.ok(emptyAll);
  click(emptyAll);
  assert.equal(emptyAll.classList.contains('is-armed'), true);
  assert.equal(emptyAll.textContent, 'Confirm');
  assert.equal(cart().length, 2);
  click(emptyAll);
  assert.deepEqual(cart(), []);
  assert.equal(emptyAll.hidden, true);
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /Your cart is empty\./);
  window.close();
});

test('the cart keeps working after a ClientRouter navigation', () => {
  const { doc, window, cart, click, button } = fixture();
  click(button('launch'));

  // ClientRouter replaces <main> (new buttons, nothing bound to the old
  // nodes), closes the drawer and fires astro:page-load.
  doc.querySelector('main')!.innerHTML =
    '<button type="button" class="cart-btn" data-cart-btn data-product="scale" data-name="Scale"' +
    ' data-price-cents="34999" data-interval="month" data-type="plan" data-price-year="349990"></button>';
  doc.querySelector<HTMLElement>('[data-cart-drawer]')!.hidden = true;
  doc.dispatchEvent(new window.Event('astro:before-preparation'));
  assert.equal(doc.body.style.overflow, '', 'a navigation never leaves the page scroll-locked');
  doc.dispatchEvent(new window.Event('astro:page-load'));

  // State survives the swap: badge and drawer show the plan added before it.
  assert.equal(doc.querySelector('[data-cart-count]')!.textContent, '1');
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /Launch/);

  // The freshly rendered button works without re-binding, and the drawer still
  // opens (its markup was replaced by the router).
  click(doc.querySelector('[data-product="scale"]'));
  assert.deepEqual(cart().map((i) => i.key), ['scale-month']);
  click(doc.querySelector('[data-cart-open]'));
  assert.equal(doc.querySelector<HTMLElement>('[data-cart-drawer]')!.hidden, false);
  window.close();
});

test('an empty cart cannot reach checkout', () => {
  const { doc, click } = fixture();
  const checkout = doc.querySelector('[data-cart-checkout]')!;
  const event = click(checkout);
  assert.equal(event.defaultPrevented, true);
  assert.equal(checkout.getAttribute('aria-disabled'), 'true');
  assert.equal((checkout as HTMLElement).tabIndex, -1);

  // …and with an item in the cart the link works again.
  click(doc.querySelector('[data-cart-btn][data-product="launch"]'));
  assert.equal(checkout.getAttribute('aria-disabled'), 'false');
  assert.equal((checkout as HTMLElement).tabIndex, 0);
  assert.equal(click(checkout).defaultPrevented, false);
});

test('cross-tab storage changes re-render the cart', () => {
  const { doc, window } = fixture();
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify([{ key: 'scale-month', product: 'scale', name: 'Scale', priceCents: 34999, interval: 'month', type: 'plan' }]),
  );
  window.dispatchEvent(new window.StorageEvent('storage', { key: STORAGE_KEY }));
  assert.equal(doc.querySelector('[data-cart-count]')!.textContent, '1');
  assert.match(doc.querySelector('[data-cart-items]')!.textContent ?? '', /Scale/);
  assert.equal(doc.querySelector('[data-cart-total]')!.textContent, 'C$349.99/mo');
  window.close();
});

test('the paid page empties the cart once', () => {
  const { doc, click, button, cart, window } = fixture();
  click(button('launch'));
  assert.equal(cart().length, 1);
  // The success page marks itself with data-cart-clear.
  const marker = doc.createElement('section');
  marker.setAttribute('data-cart-clear', '');
  doc.body.appendChild(marker);
  refresh(doc);
  assert.deepEqual(cart(), []);
  assert.equal(doc.querySelector('[data-cart-count]')!.hidden, true);
  window.close();
});

test('French drawers format money and intervals in French', () => {
  const { doc } = fixture({ french: true });
  assert.equal(intervalSuffix(doc, 'month'), '/mois');
  assert.equal(intervalSuffix(doc, 'year'), '/an');
  assert.equal(intervalSuffix(doc, 'one-time'), ' unique');
  const fmt = moneyFormat(doc);
  assert.deepEqual(fmt, { prefix: '', suffix: '\u00a0$', decimal: ',' });
  assert.equal(formatMoney(89990, fmt), '899,90\u00a0$');
  assert.equal(formatMoney(193534, fmt), '1\u00a0935,34\u00a0$');
  assert.equal(formatMoney(89990), 'C$899.90');
  assert.equal(formatMoney(19353399), 'C$193,533.99');
});

test('billing changes only touch recurring items', () => {
  const { doc, cart, click, button, window } = fixture();
  click(button('extrapage'));
  applyBilling(doc, 'year');
  assert.deepEqual(cart().map((i) => i.key), ['extrapage-one-time']);
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify([
      { key: cartKey('launch', 'month'), product: 'launch', name: 'Launch', priceCents: 8999, interval: 'month', type: 'plan' },
      { key: cartKey('extrapage', 'one-time'), product: 'extrapage', name: 'Extra Page', priceCents: 1499, interval: 'one-time', type: 'addon' },
    ]),
  );
  applyBilling(doc, 'year');
  assert.deepEqual(cart().map((i) => [i.key, i.priceCents]), [
    ['launch-year', 89990],
    ['extrapage-one-time', 1499],
  ]);
  window.close();
});

test('billing changes broadcast even when no cart item is re-priced', () => {
  const { doc, window, click } = fixture();
  const seen: string[] = [];
  window.addEventListener('webao:billing-change', (event) => {
    seen.push(((event as CustomEvent).detail as { billing: string }).billing);
  });
  // Empty cart: the old code only broadcast when items converted, so
  // term-dependent UI (the Ads Starter card) never re-checked and stayed
  // stuck on the old term until a reload.
  click(doc.querySelector('[data-billing-opt="year"]'));
  assert.deepEqual(seen, ['year']);
  assert.equal(window.localStorage.getItem(BILLING_KEY), 'year');
  click(doc.querySelector('[data-billing-opt="month"]'));
  assert.deepEqual(seen, ['year', 'month']);
  assert.equal(window.localStorage.getItem(BILLING_KEY), 'month');
  window.close();
});

test('drawer focus: opening moves focus inside, Tab is trapped, closing returns focus', async () => {
  const { doc, window, click } = fixture();
  const openBtn = doc.querySelector<HTMLElement>('[data-cart-open]')!;
  const closeBtn = doc.querySelector<HTMLElement>('[data-cart-close]')!;
  const checkout = doc.querySelector<HTMLElement>('[data-cart-checkout]')!;
  const tab = (shift = false) =>
    doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true }));

  openBtn.focus();
  click(openBtn);
  assert.equal(doc.activeElement, closeBtn, 'opening focuses the drawer close button');

  checkout.focus();
  tab();
  assert.equal(doc.activeElement, closeBtn, 'Tab on the last focusable wraps to the first');

  closeBtn.focus();
  tab(true);
  assert.equal(doc.activeElement, checkout, 'Shift+Tab on the first focusable wraps to the last');

  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(doc.activeElement, openBtn, 'closing returns focus to the opener');

  // With the drawer closed, Tab is untouched by the trap.
  tab();
  assert.equal(doc.activeElement, openBtn);
  window.close();
});

test('drawer re-renders keep focus inside the drawer', () => {
  // Removing an item, emptying the cart and switching to the Lead Pack all
  // re-render the drawer, which used to destroy or hide the focused
  // control and drop keyboard focus to the page body behind the overlay.
  const item = (product: string, name: string, priceCents: number, type: CartItem['type']): CartItem => ({
    key: `${product}-month`,
    product,
    name,
    priceCents,
    interval: 'month',
    type,
  });
  const { doc, window, click, button } = fixture({
    cart: [item('localseo', 'Local SEO Management', 15999, 'addon'), item('review', 'Review Generation Engine', 34999, 'addon')],
  });
  click(doc.querySelector('[data-cart-open]'));

  // Pack switch: the suggestion hides, focus lands on Checkout.
  const packSwitch = doc.querySelector<HTMLElement>('[data-pack-switch]')!;
  packSwitch.focus();
  click(packSwitch);
  assert.equal(doc.activeElement, doc.querySelector('[data-cart-checkout]'), 'pack switch focuses checkout');
  click(button('extrapage'));

  // Removing an item: focus moves to a remaining remove button.
  const remove = doc.querySelector<HTMLElement>('[data-remove-key="lead-pack-month"]')!;
  remove.focus();
  click(remove);
  assert.equal(
    (doc.activeElement as HTMLElement)?.dataset.removeKey,
    'extrapage-one-time',
    'removing an item focuses the next remove button',
  );

  // Emptying the cart: the confirm button hides, focus lands on the
  // empty-state starter instead of the body.
  const emptyAll = doc.querySelector<HTMLElement>('[data-cart-empty-all]')!;
  emptyAll.focus();
  click(emptyAll);
  click(emptyAll);
  assert.equal(
    doc.activeElement,
    doc.querySelector('[data-cart-items] [data-cart-btn][data-product="grow"]'),
    'emptying the cart focuses the starter button',
  );
  window.close();
});

// ---------------------------------------------------------------------------
// Cart conflicts: the popup blocks the impossible combination and offers a
// fix that runs the change in one tap.
// ---------------------------------------------------------------------------

test('an add-on already included in the plan shows the popup and is not added', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('grow'));
  click(button('quotephoto'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Quote Photo Upload is already included in Grow.');
  assert.deepEqual(conflictButtons(), ['Keep Grow']);
  assert.deepEqual(cart().map((i) => i.key), ['grow-month']);
  clickConflictButton('Keep Grow');
  assert.equal(conflict().hidden, true);
  assert.deepEqual(cart().map((i) => i.key), ['grow-month']);
  window.close();
});

test('a second Ads option shows the popup and the fix swaps it in', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('ads-pack'));
  click(button('ads-meta'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'You can only have one Ads option at a time.');
  assert.deepEqual(conflictButtons(), ['Replace Ads Pack with Meta', "Don't add it"]);
  assert.deepEqual(cart().map((i) => i.key), ['ads-pack-month']);
  clickConflictButton('Replace Ads Pack with Meta');
  assert.equal(conflict().hidden, true);
  assert.deepEqual(cart().map((i) => i.key), ['ads-meta-month']);
  window.close();
});

test('the main Ads button keeps the dearer option; the cheaper swap is second', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('ads-meta'));
  click(button('ads-starter'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'You can only have one Ads option at a time.');
  // Meta ($649.99) costs more than the Starter test ($399.99), so keeping
  // Meta is the main button and swapping down is only the second choice.
  assert.deepEqual(conflictButtons(), ['Keep Meta', 'Replace Meta with Starter test']);
  assert.deepEqual(cart().map((i) => i.key), ['ads-meta-month']);
  clickConflictButton('Keep Meta');
  assert.equal(conflict().hidden, true);
  assert.deepEqual(cart().map((i) => i.key), ['ads-meta-month']);
  click(button('ads-starter'));
  clickConflictButton('Replace Meta with Starter test');
  assert.deepEqual(cart().map((i) => i.key), ['ads-starter-month']);
  window.close();
});

test('adding a bundle keeps the dearer side when its components cost more', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('localseo'));
  click(button('review'));
  click(button('lead-pack'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Lead Pack already includes Local SEO Management, Review Generation Engine.');
  // Local SEO + Review ($259.98) cost more than the Lead Pack ($239.99).
  assert.deepEqual(conflictButtons(), [
    'Keep Local SEO Management, Review Generation Engine',
    'Replace Local SEO Management, Review Generation Engine with Lead Pack',
  ]);
  assert.deepEqual(cart().map((i) => i.key), ['localseo-month', 'review-month']);
  clickConflictButton('Keep Local SEO Management, Review Generation Engine');
  assert.equal(conflict().hidden, true);
  assert.deepEqual(cart().map((i) => i.key), ['localseo-month', 'review-month']);
  click(button('lead-pack'));
  clickConflictButton('Replace Local SEO Management, Review Generation Engine with Lead Pack');
  assert.deepEqual(cart().map((i) => i.key), ['lead-pack-month']);
  window.close();
});

test('the second bundle keeps the dearer Lead Pack as the main button', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('lead-pack'));
  click(button('visibility-pack'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Lead Pack and Visibility Pack both include the Review Generation Engine.');
  assert.deepEqual(conflictButtons(), ['Keep Lead Pack', 'Replace Lead Pack with Visibility Pack']);
  assert.deepEqual(cart().map((i) => i.key), ['lead-pack-month']);
  clickConflictButton('Keep Lead Pack');
  assert.equal(conflict().hidden, true);
  assert.deepEqual(cart().map((i) => i.key), ['lead-pack-month']);
  click(button('visibility-pack'));
  clickConflictButton('Replace Lead Pack with Visibility Pack');
  assert.deepEqual(cart().map((i) => i.key), ['visibility-pack-month']);
  window.close();
});

test('the Growth Bundle asks before replacing Grow, and wins over the Lead Pack', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('grow'));
  click(button('growth-bundle'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Growth Bundle already includes Grow.');
  assert.deepEqual(conflictButtons(), ['Replace Grow with Growth Bundle', "Don't add it"]);
  assert.deepEqual(cart().map((i) => i.key), ['grow-month']);
  clickConflictButton('Replace Grow with Growth Bundle');
  assert.deepEqual(cart().map((i) => i.key), ['growth-bundle-month']);
  click(button('lead-pack'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Growth Bundle and Lead Pack both include the Review Generation Engine.');
  assert.deepEqual(conflictButtons(), ['Keep Growth Bundle', 'Replace Growth Bundle with Lead Pack']);
  assert.deepEqual(cart().map((i) => i.key), ['growth-bundle-month']);
  window.close();
});

test('the Growth Engine asks before replacing the Starter test', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('ads-starter'));
  click(button('growth-engine'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Growth Engine already includes Starter test.');
  assert.deepEqual(conflictButtons(), ['Replace Starter test with Growth Engine', "Don't add it"]);
  assert.deepEqual(cart().map((i) => i.key), ['ads-starter-month']);
  clickConflictButton('Replace Starter test with Growth Engine');
  assert.deepEqual(cart().map((i) => i.key), ['growth-engine-month']);
  window.close();
});

test('switching to a plan that excludes a cart add-on offers to remove it', () => {
  const { cart, click, button, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('grow'));
  click(button('review'));
  click(button('scale'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), "Switching to Scale doesn't work with Review Generation Engine.");
  assert.deepEqual(conflictButtons(), ['Switch and remove Review Generation Engine', 'Keep Grow']);
  assert.deepEqual(cart().map((i) => i.key), ['grow-month', 'review-month']);
  clickConflictButton('Switch and remove Review Generation Engine');
  assert.deepEqual(cart().map((i) => i.key), ['scale-month']);
  window.close();
});

test('yearly billing with a monthly-only item offers to drop it and switch', () => {
  const { cart, click, button, doc, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('grow'));
  click(button('ads-starter'));
  click(doc.querySelector('[data-billing-opt="year"]'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), "Yearly billing isn't available with Starter test. They're monthly only.");
  assert.deepEqual(conflictButtons(), ['Remove Starter test and switch to yearly', 'Keep as is']);
  assert.deepEqual(cart().map((i) => i.key), ['grow-month', 'ads-starter-month']);
  assert.equal(window.localStorage.getItem(BILLING_KEY), null);
  clickConflictButton('Remove Starter test and switch to yearly');
  assert.deepEqual(cart().map((i) => i.key), ['grow-year']);
  assert.equal(window.localStorage.getItem(BILLING_KEY), 'year');
  window.close();
});

test('yearly billing with only monthly-only items offers nothing but staying monthly', () => {
  const { cart, click, button, doc, conflict, conflictMessage, conflictButtons, window } = fixture();
  click(button('ads-starter'));
  click(doc.querySelector('[data-billing-opt="year"]'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), "Yearly billing isn't available with Starter test. They're monthly only.");
  assert.deepEqual(conflictButtons(), ['Keep as is']);
  assert.deepEqual(cart().map((i) => i.key), ['ads-starter-month']);
  assert.equal(window.localStorage.getItem(BILLING_KEY), null);
  window.close();
});

test('the yearly toggle converts the AI Pack and blocks only on the Starter test', () => {
  const { cart, click, button, doc, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture();
  click(button('ai-pack'));
  click(button('ads-starter'));
  click(doc.querySelector('[data-billing-opt="year"]'));
  assert.equal(conflict().hidden, false);
  // The Pack is yearly available, so only the Starter test blocks the switch.
  assert.equal(conflictMessage(), "Yearly billing isn't available with Starter test. They're monthly only.");
  assert.deepEqual(conflictButtons(), ['Remove Starter test and switch to yearly', 'Keep as is']);
  clickConflictButton('Remove Starter test and switch to yearly');
  assert.deepEqual(cart().map((i) => [i.key, i.priceCents]), [['ai-pack-year', 399990]]);
  assert.equal(window.localStorage.getItem(BILLING_KEY), 'year');
  window.close();
});

test('a stale conflicting cart is caught at checkout and the fix removes the extra item', () => {
  const { cart, click, doc, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture({
    cart: [
      { key: cartKey('grow', 'month'), product: 'grow', name: 'Grow', priceCents: 14999, interval: 'month', type: 'plan' },
      { key: cartKey('quotephoto', 'month'), product: 'quotephoto', name: 'Quote Photo Upload', priceCents: 999, interval: 'month', type: 'addon' },
    ],
  });
  click(doc.querySelector('[data-cart-checkout]'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Quote Photo Upload is already included in Grow.');
  assert.deepEqual(conflictButtons(), ['Remove Quote Photo Upload', 'Keep as is']);
  clickConflictButton('Remove Quote Photo Upload');
  assert.deepEqual(cart().map((i) => i.key), ['grow-month']);
  window.close();
});

test('checkout of a stale Ads cart removes the cheaper option', () => {
  const { cart, click, doc, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture({
    cart: [
      { key: cartKey('ads-both', 'month'), product: 'ads-both', name: 'Meta + Google', priceCents: 99999, interval: 'month', type: 'addon' },
      { key: cartKey('ads-pack', 'month'), product: 'ads-pack', name: 'Ads Pack', priceCents: 64999, interval: 'month', type: 'addon' },
    ],
  });
  click(doc.querySelector('[data-cart-checkout]'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'You can only have one Ads option at a time.');
  assert.deepEqual(conflictButtons(), ['Remove Ads Pack', 'Keep as is']);
  clickConflictButton('Remove Ads Pack');
  assert.deepEqual(cart().map((i) => i.key), ['ads-both-month']);
  window.close();
});

test('checkout of a stale two-plan cart keeps the dearer plan', () => {
  const { cart, click, doc, conflict, conflictMessage, conflictButtons, clickConflictButton, window } = fixture({
    cart: [
      { key: cartKey('launch', 'month'), product: 'launch', name: 'Launch', priceCents: 8999, interval: 'month', type: 'plan' },
      { key: cartKey('scale', 'month'), product: 'scale', name: 'Scale', priceCents: 34999, interval: 'month', type: 'plan' },
    ],
  });
  click(doc.querySelector('[data-cart-checkout]'));
  assert.equal(conflict().hidden, false);
  assert.equal(conflictMessage(), 'Only one website plan can be bought at a time.');
  assert.deepEqual(conflictButtons(), ['Remove Launch', 'Keep as is']);
  clickConflictButton('Remove Launch');
  assert.deepEqual(cart().map((i) => i.key), ['scale-month']);
  window.close();
});

test('a product removed from the catalog is dropped from a stored cart on load', () => {
  const { cart, window } = fixture({
    cart: [
      { key: 'ai-website-chat-month', product: 'ai-website-chat', name: 'AI Website Chat', priceCents: 14999, interval: 'month', type: 'addon' },
      { key: cartKey('grow', 'month'), product: 'grow', name: 'Grow', priceCents: 14999, interval: 'month', type: 'plan' },
    ],
  });
  assert.deepEqual(cart().map((i) => i.key), ['grow-month']);
  window.close();
});

test('Local SEO + Reviews shows the Lead Pack suggestion with the computed saving', () => {
  const { doc, cart, click, button, window } = fixture();
  click(button('localseo'));
  click(button('review'));
  const suggest = doc.querySelector<HTMLElement>('[data-pack-suggest]')!;
  assert.equal(suggest.hidden, false);
  const text = doc.querySelector<HTMLElement>('[data-pack-suggest-text]')!.textContent ?? '';
  assert.match(text, /C\$509\.98\/mo/);
  assert.match(text, /C\$499\.99\/mo/);
  assert.match(text, /C\$659\.97\/mo/);
  assert.match(text, /C\$159\.98\/mo/);
  assert.deepEqual(cart().map((i) => i.key), ['localseo-month', 'review-month']);
  window.close();
});

test('switching to the Lead Pack replaces both add-ons on the same term', () => {
  const { doc, cart, click, button, window } = fixture();
  click(button('localseo'));
  click(button('review'));
  click(doc.querySelector('[data-pack-switch]'));
  assert.deepEqual(cart().map((i) => i.key), ['lead-pack-month']);
  assert.equal(doc.querySelector<HTMLElement>('[data-pack-suggest]')!.hidden, true);
  window.close();
});

test('the Lead Pack suggestion stays hidden when only one of the pair is in the cart', () => {
  const { doc, click, button, window } = fixture();
  click(button('localseo'));
  assert.equal(doc.querySelector<HTMLElement>('[data-pack-suggest]')!.hidden, true);
  window.close();
});

test('adding a product shows the add-to-cart toast with its name', async () => {
  const { doc, click, button, window } = fixture();
  click(button('grow'));
  const toast = doc.querySelector<HTMLElement>('[data-cart-toast]')!;
  assert.equal(toast.hidden, false);
  // The visible class lands on the next animation frame (so the CSS
  // slide-up transition runs); jsdom's rAF needs one tick to fire it.
  await new Promise((resolve) => window.requestAnimationFrame(resolve));
  assert.equal(toast.classList.contains('is-visible'), true);
  assert.equal(doc.querySelector<HTMLElement>('[data-cart-toast-text]')!.textContent, 'Added Grow to cart');
  window.close();
});

test('removing a product hides the add-to-cart toast after its fade', async () => {
  const { doc, click, button, window } = fixture();
  click(button('grow'));
  const toast = doc.querySelector<HTMLElement>('[data-cart-toast]')!;
  assert.equal(toast.hidden, false);
  click(button('grow'));
  // [hidden] now removes the toast from layout (and the tab order), so
  // the hide waits out the 0.25s fade instead of cutting it: the toast
  // is still displayed right after the click, but no longer visible.
  assert.equal(toast.classList.contains('is-visible'), false);
  assert.equal(toast.hidden, false);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(toast.hidden, true);
  window.close();
});

test('a fresh toast is not hidden by a pending hide from the last one', async () => {
  const { doc, click, button, window } = fixture();
  click(button('grow'));
  const toast = doc.querySelector<HTMLElement>('[data-cart-toast]')!;
  assert.equal(toast.hidden, false);
  click(button('grow'));
  assert.equal(toast.hidden, false);
  // Add again before the 250ms delayed hide fires: the pending hide
  // must be cancelled, or it would hide the fresh toast.
  click(button('grow'));
  assert.equal(toast.hidden, false);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(toast.hidden, false);
  assert.equal(toast.classList.contains('is-visible'), true);
  window.close();
});
