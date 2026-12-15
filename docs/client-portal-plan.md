# WEBAO client portal · inventory and implementation plan

Reviewed [benjie-18/WEBAO at 458eb66](https://github.com/benjie-18/WEBAO/tree/458eb669a38c0a5c5e1147934d22c331a0daba5a) on main. File references below use that revision. This is a design and delivery plan. No application or infrastructure changes have been made.

## 1. What exists today

### Evidence and limits

Public GETs returned HTTP 200 after redirects for [home](https://webao.ca/), [French home](https://webao.ca/fr/), [pricing](https://webao.ca/pricing/), [start](https://webao.ca/start/), [checkout](https://webao.ca/checkout/), [French checkout](https://webao.ca/fr/checkout/), [portal](https://webao.ca/portal/), [French portal](https://webao.ca/fr/portail/), [admin](https://webao.ca/admin/) and [support](https://webao.ca/support/). Both portal templates advertise a 30-minute email link and access from payment confirmation. This checks delivered markup, including initially hidden sections. Signed-in behavior below comes from code and tests. No production sign-in, purchase, email, database read, Stripe dashboard inspection or deployment verification took place. The production commit and enabled event subscriptions remain unconfirmed.

### From selection to a returning client

| Area | Existing behavior and source | Implication |
|---|---|---|
| Entry | Desktop, mobile and footer links in src/layouts/BaseLayout.astro. Both portal routes render src/components/pages/PortalPage.astro with noIndex. | Keep URLs and locale switching. Make “Sign in” and “My account” easy to find. |
| Product selection | src/lib/cart-catalog.ts contains 30 product entries including legacy ads-pack. src/components/pricing/PlanEstimator.astro recommends a cart choice from answers. src/lib/cart-ui.ts:789 suggests Lead Pack for Local SEO + Reviews. | These suggestions know the current cart or answers. Neither reads a client's purchases. Reuse localized copy, catalog and controls. |
| Compatibility | src/lib/cart-rules.ts defines included features, plan restrictions, bundle contents, AI and ads alternatives. The browser and worker use these rules. | Extend the checks to existing services. A cart can be internally valid and still duplicate an active service. |
| Details | StartPage.astro, src/lib/start-ui.ts and CheckoutPage.astro collect name, business and email, store details in sessionStorage and keep the cart separately in localStorage. Checkout handles missing details, Stripe pricing and retry. | Preserve the two-step guest purchase. Signed-in offers can skip repeated data entry. Browser storage is temporary. |
| Payment | worker/checkout.ts:209–414 resolves keys against PRICE_MAP, supports legacy fallback, one-time payment or subscription with optional one-time lines, one recurring interval, quantity one per distinct key. Embedded Stripe Checkout returns priced lines. Locale sets success route and metadata. The buyer email is passed as customer_email. Business/name informs a description. | No durable internal order or signed-in account binding here. A returning email can generate multiple Stripe customer IDs. Item metadata is comma-separated and cut at 480 characters. |
| Confirmation | src/pages/checkout/success.astro and fr/checkout/success.astro reconstruct the summary from webao_cart_v1 and forward session_id to the portal as claim. Generic fallback assumes a website subscription. | A cleared cart, a discount, another tab or an ads-only purchase can make the message misleading. Use verified payment details. |
| Webhook | worker/stripe-webhook.ts:131–300,620 onward verifies Stripe signatures, uses a 60-second processing marker and 30-day event marker in KV. Completion finds by Stripe customer then normalized email, creates or updates a client, initializes ads and merges keys. New clients trigger staff and welcome mail. | Good integration point. Completion currently lacks the paid-state guard used by claim. KV read/write markers cannot guarantee atomic deduplication. |
| Billing | Invoice paid/failed, subscription updated/deleted, card action required, disputes and checkout expiry are handled. Billing timestamps reject older updates. worker/recovery.ts handles abandoned sessions. Standalone touchup purchases have a promotion flow, mixed purchases apply a discount at checkout. | No item-level refund history, delayed payment success/failure processing or subscription composition reconciliation in the dispatch. A dispute flag and a refund have different meanings. Preserve recovery and discount behavior. |
| Persistence | worker/clients.ts:59–125,249–370 stores Client in WEBAO_KV with email/customer lookups, one primary customer, one subscription ID, one billing status, last checkout and deduplicated items. Newest 1,000 clients are indexed. Older profiles remain stored. | Two identical purchases collapse. A second subscription can replace the first ID. One failure can color the whole account. Saving new email mappings does not retire old ones. Do not use the bounded listing as a complete migration source. |
| Access | worker/index.ts:47–57 routes portal APIs. worker/portal.ts:48–295 implements request-link, exchange, claim and logout. Unknown emails get a generic reply. Email fragment tokens expire in 30 minutes. KV-backed webao_portal cookies are Secure, HttpOnly, SameSite=Lax, normally 30 days. | No client password, setup, change or reset. Claim verifies Stripe paid status and resolves customer/email, then starts a full session. Payment alone does not prove control of a returning buyer's inbox. |
| Mail | worker/mailer.ts:97 sends client text through SMTP2GO from start@webao.ca. The Cloudflare EMAIL binding targets the internal inbox. worker/stripe-webhook.ts:550 sends first-time bilingual website onboarding instructions with a plain portal URL. | The buyer must request another email. Repeat orders skip this welcome. Failed delivery is not durably retried by this function. Stripe receipt preferences are unknown. |
| Client view | GET /api/portal/me in worker/portal.ts:126,297 returns raw items, profile, stage, billing, onboarding, review, domain and conditional ads, leads and live traffic. PortalPage.astro:605–740 renders progress, billing, card confirmation, DNS, review, ads, support and sign-out. | No rendered purchase list, receipts, renewals, per-service state or personal offers. Site onboarding dominates even for non-site orders. Preserve the working forms and decisions. |
| Fulfillment | worker/clients.ts:154–185 detects ads by key prefix and computes platform/budget. worker/portal.ts handles onboarding, review, ad lead outcomes and reminders. Builds, tenants and reports depend on existing client IDs. | Growth Engine includes ads-starter in cart rules but its own key does not match the ads prefixes. Test this explicitly. A stale ads key can outlive billing. Avoid starting site work or reminders for unrelated purchases. |
| Admin | src/components/admin/admin-app.ts:1201,1371–1489 and worker/admin.ts:663–866 list client cards with raw keys, edit stage/preview/domain/ads, build/publish, handle ad spend/packets, create a test client and view as client for 24 hours. AdminPanel.astro:227 maps static coupon copy. | No grant/revoke, private quote, assignment, expiry or offer conversion tools. A test record promoted on real payment can retain seed items. Keep synthetic purchases separate. |
| Operations | worker/auth.ts has separate shared admin authentication. wrangler.jsonc binds assets, KV and internal mail. test.webao.ca has isolated KV and TEST_MODE. Checkout is disabled and client sends suppressed there. .github/workflows/deploy.yml runs tests and integration before main deployment. | Do not copy the admin password implementation into client auth. Introduce separate transactional storage and a safe Stripe/mail test path. Update worker/API.md and worker/DEPLOY.md. |

### Baseline verification

227 focused local tests passed, zero failed or skipped, Node 24.22.3. Includes cart/catalog rules, checkout, routes, auth, portal, ads, admin, view-as, review, reports, mailer and webhook fixtures. Reproduce in Bash after installing locked dependencies.

```bash
node_modules/.bin/tsx --test tests/{cart*,checkout,start-ui,worker-{portal,admin,ads,auth,mailer,view-as,stripe-webhook,webhook-features,review-reports,routes*}}.test.ts
```

Existing tests cover duplicate delivery, repeat purchase enrichment, link exchange, paid claim, payment action, touchup promotion, onboarding and admin actions. These fixtures do not validate live delivery or parallel writes across Cloudflare regions. Full build, complete suite and Workerd integration were outside this review.

## 2. Product design

Keep the portal and turn its landing view into an account overview. A returning customer should immediately know what they have, what needs attention and what they paid. Only then show optional purchases.

1. **Overview** shows business, account email, next required action and support. Prioritize payment action, outstanding setup, review and launch. Show website steps only for website owners, ads tasks only for ads customers and delivery status for standalone work.
2. **My services** groups the active plan, included features, paid add-ons and manually supplied services. Show price and cadence, next billing or end date when verified, and a contextual action. Separate delivery status from payment status. Label included features “Included with Scale” without a second charge.
3. **Orders and billing** lists newest transactions first with localized date, line details, discounts, tax, amount paid, currency, refund state and authorized Stripe receipt/invoice links when available. Show one-time work after delivery. An expired plan remains in history. No fabricated amounts for legacy items.
4. **Recommended for you** shows up to three relevant choices, each with one reason, incremental cost, billing interval, expiry if applicable and a clear action. Pinned private offers come first. Hide the section when empty. Defer sales prompts while payment needs attention.
5. **Account** offers password change, session logout and support for verified email changes. Keep English/French navigation, localized CAD formatting, accessible labels, keyboard focus, password-manager autofill, show-password toggle, pasteable codes, mobile layouts and announced status messages.

Example — a Grow client buys a second website touchup. The overview still says Grow, photo quotes remain included, and history has two separately dated touchups. An assigned touchup offer becomes purchased only for the matching checkout. Neither payment resets the password or launches a second website onboarding.

## 3. Checkout email and password setup

Use one account per normalized checkout email initially, tied to an immutable client ID. Preserve the entered display address. Trim and lowercase consistently. Never strip plus tags or dots. Shared inboxes represent one account until explicit membership support exists.

| Situation | Expected experience |
|---|---|
| First verified purchase | Send one WEBAO confirmation in checkout language with order summary, **Set my password**, a single-use code and expiry. The link opens the password form directly. Buyers on another device can enter email and code. No reusable password is emailed. |
| Setup | Link and code are alternatives for the same challenge. Ask for a new password, confirm it, create a fresh session and land on the purchased service. A link preview or GET must never consume the invitation. |
| Repeat purchase | Send order confirmation and **View my services**. Keep credentials unchanged. If setup is still pending, provide a fresh invitation and invalidate earlier setup credentials. |
| Existing passwordless client | Offer **Set up my password** using the verified email flow. Keep existing magic-link access during migration. Offer setup inside the portal with fresh inbox verification. No forced re-purchase. |
| Forgotten password | Generic response, expiring reset challenge, new password, revoke prior sessions and outstanding links, notify owner. Expired or used links offer resend. |
| Delayed payment or email | Show “Confirming payment” or “Check your inbox” with masked destination, retry and support. A failed email never undoes a paid order. |

Proposed controls and contracts

- POST /api/portal/login accepts email/password. POST /api/portal/password/request accepts email and setup/reset purpose. POST /api/portal/password/complete accepts challenge proof and new password. POST /api/portal/password/change requires current password and a real client session. Continue me and logout. Use generic responses and similar timing for unknown accounts.
- Generate a high-entropy fragment link and an eight-digit code. Store only keyed digests with client, purpose, generation, expiry and attempt count. Proposed defaults are 15 minutes, five tries and a 60-second resend cooldown with per-IP and per-account limits. Strip the fragment before analytics. Atomically consume either proof and invalidate its sibling when saving the password.
- Use a Workers-compatible reviewed password library with Argon2id after benchmarking runtime limits, or a managed identity service supporting this flow. Store versioned, salted hashes only. Allow passphrases and password managers. Check compromised-password policy, enforce origin and CSRF controls, rotate sessions and check a credential version on every authenticated request. Never expose secrets through logs, admin cards or client JSON.
- Replace full-session guest claim with a short-lived, browser-bound order status check. A signed-in matching customer keeps their session. Guests verify email before accessing any account history. On an email mismatch, offer sign-in or support. Never silently change an established login from Stripe billing details. Retire previous mappings after a verified change.
- Keep admin view clearly marked. Block password, account, purchase and billing operations server-side while impersonating. Preserve a separate path for authorized staff grants. Harden shared admin access and use individual staff identity before attributing edits to a named person.

## 4. Reliable automatic purchase tracking

### Proposed storage

Add a Cloudflare D1 binding with separate test and production migrations. Keep existing KV profiles, onboarding, sites and ads by client ID. D1 owns the following new records. Its uniqueness constraints and atomic batches address cases that KV get/put pairs cannot. This introduces a database dependency, migration and backup work.

| Records | Fields and constraints |
|---|---|
| accounts, customer_links | Unique verified email and client ID, language, verification state, credential version. Multiple Stripe customer IDs per client, each mapped to one client per environment. |
| credentials, challenges, sessions | Restricted access, digests, expiry, usage/revocation, session type. Store no password on Client. |
| checkout_attempts, orders, order_lines | Internal attempt ID, selected version and client if signed in. Unique Stripe session, payment/invoice references, timestamps, currency, totals in cents, item/price IDs, quantities, interval, localized title snapshot, discounts, taxes. |
| subscriptions, subscription_items, transactions | Per-subscription status, product composition, period boundaries, cancel-at-end, renewal invoices, payments and adjustments. Uniqueness by Stripe object and environment. Associate the initial invoice with the original order to avoid counting revenue twice. |
| services | Client, product, source line or manual grant, effective dates, access state, delivery state, revocation reason. Derive included features from versioned plan/bundle rules. |
| offers, offer_versions, assignments | Client targeting, localized content, price reference, recurrence, priority, schedule, eligibility, dismissal, reservation and converted order. Immutable published versions. |
| stripe_events, outbox, admin_audit | Unique event IDs, retry state, work leases, stable notification keys, actor, timestamp and before/after changes. Minimize retained personal data. |

### Write and refresh flow

1. Resolve standard cart keys or a private offer on the Worker. Validate terms and conflicts, persist an attempt and pass its opaque ID to Stripe. Use an idempotency key for retries. For authenticated clients reuse a verified Stripe customer where appropriate. Preserve guest checkout and both return routes. Keep item metadata for diagnostics only.
2. Verify webhook signatures on the raw body. Persist the event before acknowledgement, with a retry worker for pending work. Retrieve canonical Stripe session and all paginated lines, including discounts and actual totals. Map price IDs to versioned products. Queue unknown prices for staff review without losing the payment.
3. Bind by trusted attempt/client and mapped Stripe customer. Treat guest email as a proposed association. Conflicting ownership, mismatched verified addresses and ambiguous historical records require review. A matching string must never confer sign-in. Permit one-time sessions with no Stripe customer.
4. Record pending completion without granting access. Fulfill once on confirmed paid status, including checkout.session.async_payment_succeeded. Handle async failure and expiry. Decide explicitly whether a verified zero-total promotion qualifies. In one atomic batch persist order, lines, service changes, offer conversion and notification jobs. Deduplicate by business object as well as event. Retry mail independently with stable keys. Use an encrypted, short-lived delivery payload for any queued setup secret and purge after delivery.
5. Reconcile subscription.created/updated/deleted under customer.subscription, invoice paid/failed/action-required, refund changes and dispute outcomes. Refresh current Stripe state on stale or ambiguous delivery. Do not drop events that arrive before account linkage. Preserve access until a scheduled end, flag past due with a grace policy, keep unrelated subscriptions active. Partial refunds adjust money without arbitrarily revoking an entire service. Route ambiguous adjustments for review.
6. Expose GET /api/portal/services, /orders?cursor= and /offers scoped to the session. Return a small summary and data version in /me. Exclude internal notes and provider secrets. Use private no-store responses. Success pages poll a browser-bound status endpoint with backoff for up to 30 seconds, then offer refresh and support. Refresh the portal on return, focus and periodically while visible. Update changed sections without erasing unsaved forms. Target visibility within 30 seconds of processed payment or admin save.
7. Run scheduled reconciliation for missing events, unlinked orders, failed emails and expired reservations. Alert on blocked work and expose retry status to staff. Use the same idempotent write path for replays. Preserve existing touchup discounts, reminders, recovery and staff notifications exactly once per qualifying business action.

## 5. Admin items and offers

Extend **Admin → Clients** with searchable account details, a service list, order history, offer list and audit timeline. Keep Stripe purchases read-only. Two distinct actions prevent accidental charges.

| Action | Inputs | Result |
|---|---|---|
| Add item | Existing product or private custom title and description, client, source such as included/offline/complimentary, dates, fulfillment, optional external reference and internal reason | Preview, confirm and show immediately in My services. No Stripe charge or artificial paid order. Allow expiry or audited revocation. |
| Create offer | Catalog item or bespoke service, target client, English/French name, benefit, amount in CAD, one-time/monthly/yearly, expiry, priority and optional terms | Save draft, preview as client, publish, pause or withdraw. An offer never grants service on its own. |
| Correct a record | Reason, selected manual item or offer version, replacement values | Keep prior values and actor. Direct staff to Stripe for payment adjustments. Reconcile changes back into history. |

- Add admin-only endpoints under /api/admin/clients/:id for grants and offers, with explicit publish, revoke and archive actions. Validate fields server-side and escape custom plain text. Require a reason for overrides. Prevent duplicate submissions and stale edits with request keys and revision checks. Show an optional notification preview before sending anything.
- For a bespoke sale, create or bind a validated Stripe Product/Price on publish using the Worker. Keep the private mapping separate from public PRICE_MAP. Changes create a new version. Never accept price or client identity from the buyer. If provisioning fails, keep the draft unpublished.
- POST /api/portal/offers/:id/checkout rechecks session ownership, availability, version, prior purchases, interval, discount eligibility and compatibility. Reserve a single-use offer against one open Stripe session. Reuse on double click, release after confirmed expiry and expire outstanding sessions on withdrawal where possible. Honor a payment confirmed before withdrawal. Convert on verified fulfillment only. Do not replace a customer's unrelated public cart.
- Start with deterministic recommendations. Expand active bundles and plan inclusions, normalize legacy aliases, exclude owned, included, incompatible, expired, dismissed and pending items. Deduplicate by benefit. Rank eligible assigned offers before general suggestions. Revalidate on checkout. Do not recommend replacements that would bill overlapping plans. Route upgrades requiring proration to support until a dedicated change flow exists.

| Customer | Expected decision |
|---|---|
| Scale | Suppress photo quotes, reviews, booking and reporting because they are included. |
| Grow with no booking service | Suggest booking when relevant to the business. Explain what it adds. Exclude Lead Pack under current rules. |
| Growth Engine | Recognize Grow, Local SEO, reviews and Ads Starter. Show corresponding onboarding and suppress duplicate ads. |
| One-time touchup only | Show the work and any eligible existing promotion. Offer a plan when appropriate. No website build checklist until purchased. |
| Manual booking grant | Show source and end date. Suppress booking offers while active. Recompute on expiry. |
| No safe match | Show services and support without a generic sales card. |

## 6. Delivery order and acceptance gates

| Phase | Changes | Gate before expanding rollout |
|---|---|---|
| 1 · Baseline and migration | Add migrations, test bindings, feature switches and fixtures. Dry-run paginated KV profile enumeration and Stripe historical import. | Compare counts, totals by currency, repeat purchases, customer collisions, unknown prices and unlinked records. No emails, discounts, grants or builds triggered by historical import. |
| 2 · Tracking | Refactor worker/checkout.ts and stripe-webhook.ts around shared order processing and retries. Add read APIs and verified success summary. | Shadow the current webhook without duplicate side effects. Replay concurrent, reversed and missing events. Confirm one order and correct services. |
| 3 · Access | Extend worker/portal.ts, mailer.ts, both success pages and PortalPage.astro. Ship confirmation, setup, sign-in, reset and session controls together. | New and legacy clients can enter in both languages. Setup proof is consumed once even under simultaneous attempts. A guest payment cannot open another client's account. |
| 4 · Portal | Add localized overview, services and history. Move ads, onboarding, review and reminder gates to verified service ownership. | Website-only, ads-only, mixed, one-time, canceled and past-due customers see only relevant tasks. Existing project progress survives migration. |
| 5 · Admin and recommendations | Extend AdminPanel.astro, admin-app.ts, worker/admin.ts and shared eligibility logic. Release manual items first, then assigned offers and automatic recommendations. | A grant appears without payment. A private offer is visible only to its owner, converts once and disappears on purchase. No duplicate charge for included benefits. |
| 6 · Rollout | Update worker/index.ts, types, wrangler.jsonc, worker/API.md, worker/DEPLOY.md and deployment workflow. Start with internal fixtures, then invited customers, then all accounts. | Monitor payment-to-portal delay, discrepancies, delivery failures, setup completion, sign-in success, unresolved orders and offer conversion. Verify rollback before enabling broadly. |

### Historical data and rollback

Enumerate actual client profile keys with pagination and validate IDs. Exclude test profiles and flag possible promoted test data. Join Stripe sessions, prices, invoices, subscriptions and refunds by stable IDs. Keep unmapped legacy items labeled “Previously recorded” with unknown dates and amounts. Never infer paid totals from current catalog prices. Review conflicts before exposing history. Backfill against a recorded cutoff, replay later events and rerun to prove idempotency.

Maintain a derived legacy item projection during the transition. Migrate every consumer before retiring it. Keep old sessions compatible only where their verification level is known. During rollback disable new offers and password setup independently, preserve webhook ingestion and paid orders, and retain verified email access. Never re-enable unrestricted guest claims. Back up data before migrations and avoid destructive schema changes during rollout.

### Test plan

- Extend tests/checkout.test.ts, worker-stripe-webhook.test.ts and worker-webhook-features.test.ts for identical repeat buys, mixed baskets, multiple Stripe customers, two subscriptions, delayed settlement, expired attempts, discounts, partial refunds, disputes, unknown prices and out-of-order renewal events.
- Extend worker-portal.test.ts, worker-mailer.test.ts and worker-view-as.test.ts for delivery failure, resend, expired proof, wrong code limits, simultaneous redemption, password reset, session revocation, account isolation, claim restrictions and admin-view restrictions.
- Extend worker-admin.test.ts and cart-rules.test.ts for custom item lifecycle, price versions, targeting, bundle expansion, incompatible terms, expiry during checkout, concurrent clicks and audit records.
- Add browser coverage for EN/FR mobile and desktop, empty/loading/error states, keyboard operation, screen-reader announcements, password managers, stale tabs, missing local storage and confirmation on another device. Check public pricing and onboarding for regressions.
- Run the full suite and Workerd integration with isolated D1 and KV. Use Stripe test credentials and a captured mail transport in an isolated environment because current TEST_MODE blocks checkout and sends. Never use production transactions for automated tests.

### Decisions to confirm before release

The proposed defaults are one login per checkout email, a 15-minute dual-path setup invitation, continued email access for migration, separate manual grants and payable offers, and D1 for transactional data. Confirm shared-business access needs, past-due grace and refund rules, whether fully discounted orders qualify, custom recurring billing terms, historical import scope and which transactional messages Stripe already sends. These decisions affect rollout and copy. They do not prevent inventory, schema design or fixture work.
