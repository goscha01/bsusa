/**
 * BSUSA GTM dataLayer helpers.
 *
 * Never put payment details, donor email, full name, participant PII,
 * organization legal name, EIN, mailing address, selected program slugs,
 * or assessment answers into dataLayer. Program slugs can themselves be
 * sensitive (e.g. Emotional Well-being) so apply events carry no payload.
 *
 * ## Conversion-counting policy
 *
 * `donation_completed` is the canonical "a verified donation happened"
 * event. GA4 "key event" + Google Ads conversion imports should be
 * configured on THIS event only. It carries:
 *   - `transaction_id`: Stripe Checkout session id — unique per payment
 *     and stable across page reloads. Used by GA4 for ecommerce dedupe.
 *   - `value` + `currency`: actual USD value (dollars, not cents).
 *   - `donor_type`: individual | organization — segmentation only.
 *
 * `organization_donation_completed` and `donation_subscription_started`
 * are SEGMENTATION events that also fire on success, but are NOT primary
 * conversions. Use them for custom audiences + secondary KPI dashboards.
 *
 * ## Test-mode isolation
 *
 * When the frontend is built with a `pk_test_` publishable key, donation
 * events fire with a `_test` suffix (e.g. `donation_completed_test`).
 * Primary conversions in Google Ads are configured on the un-suffixed
 * event, so test-mode checkouts cannot produce production conversions.
 * The Stripe session id itself also starts `cs_test_` in test mode,
 * giving a second belt-and-braces signal for GA4-side filtering.
 */

import type {
  ContributionType,
  DonorType,
  Frequency,
} from "./donation";
// Re-export pure helpers from analytics-core.mjs so there's one source of
// truth. The .mjs file is importable by node:test without a TS toolchain.
import {
  classifyInboxFromEmail,
  isTestModeFromPk,
  suffixForMode as suffixForModeCore,
} from "./analytics-core.mjs";

export { classifyInboxFromEmail };

export type Inbox = "donations" | "help" | "info" | "other";

type DataLayerEvent = {
  event: string;
  // Allowed non-PII fields:
  amount_usd?: number;      // legacy — same value as `value`, kept for GTM back-compat
  value?: number;           // GA4 ecommerce convention (USD, dollars)
  currency?: string;        // GA4 ecommerce convention ("USD")
  transaction_id?: string;  // GA4 ecommerce convention — stable unique id per payment
  frequency?: Frequency;
  campaign?: string;
  donor_type?: DonorType;
  contribution_type?: ContributionType;
  session_id?: string;      // legacy — same value as transaction_id
  is_test?: boolean;
  // Email-contact event only:
  inbox?: Inbox;
  page?: string;
  // Mission-video engagement events only:
  video_name?: string;
  video_language?: string;
  page_path?: string;
};

declare global {
  interface Window {
    dataLayer?: DataLayerEvent[];
  }
}

function push(evt: DataLayerEvent) {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(evt);
}

/**
 * Returns true when the frontend is built with a Stripe TEST publishable
 * key — meaning any payment that completes here is a test-mode donation
 * that must NOT reach production conversion reporting.
 */
export function isTestModeStripe(): boolean {
  return isTestModeFromPk(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "");
}

/**
 * In test mode, donation events get a `_test` suffix so Google Ads
 * conversion imports (configured on the un-suffixed events) can never
 * count test-mode payments.
 */
function suffixForMode(base: string): string {
  return suffixForModeCore(base, { isTest: isTestModeStripe() });
}

/**
 * Cross-tab, cross-session dedupe for completion events. localStorage
 * persists across tabs, browser restarts, and refreshes — so the same
 * session_id can only ever fire conversion events once per browser.
 * Entries are tagged with a timestamp and GC'd after 30 days so storage
 * doesn't grow unbounded for heavy fundraising periods.
 */
const DEDUPE_KEY_PREFIX = "bsusa_gtm_completion_";
const DEDUPE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function hasFiredCompletion(sessionId: string): boolean {
  if (typeof window === "undefined") return true; // SSR → never fire
  try {
    const raw = window.localStorage.getItem(DEDUPE_KEY_PREFIX + sessionId);
    if (!raw) return false;
    const ts = Number.parseInt(raw, 10);
    if (!Number.isFinite(ts)) return true; // treat garbled as "already fired" to avoid double-fire
    return Date.now() - ts < DEDUPE_TTL_MS;
  } catch {
    // If storage is unavailable (private browsing quirks), act as if we've
    // already fired. Missing a conversion event is less bad than firing it
    // twice and overstating donation count.
    return true;
  }
}

export function markFiredCompletion(sessionId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEDUPE_KEY_PREFIX + sessionId, String(Date.now()));
    let scanned = 0;
    for (let i = 0; i < window.localStorage.length && scanned < 20; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(DEDUPE_KEY_PREFIX)) continue;
      scanned++;
      const v = Number.parseInt(window.localStorage.getItem(k) || "0", 10);
      if (!Number.isFinite(v) || Date.now() - v > DEDUPE_TTL_MS) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // ignore
  }
}

export function trackDonationCheckoutInitiated(opts: {
  amountCents: number;
  frequency: Frequency;
  donorType: DonorType;
  contributionType: ContributionType;
  campaign?: string;
}) {
  push({
    event: suffixForMode("donation_checkout_initiated"),
    amount_usd: opts.amountCents / 100,
    value: opts.amountCents / 100,
    currency: "USD",
    frequency: opts.frequency,
    donor_type: opts.donorType,
    contribution_type: opts.contributionType,
    campaign: opts.campaign,
    is_test: isTestModeStripe(),
  });
}

/**
 * Canonical "donation confirmed" event. Fires once per verified payment,
 * after server-side Stripe session verification succeeds (see
 * pages/donate/success.tsx). Google Ads primary conversions should be
 * imported from GA4 on THIS event only.
 */
export function trackDonationCompleted(opts: {
  transactionId: string;
  amountCents?: number;
  frequency?: Frequency;
  donorType?: DonorType;
  contributionType?: ContributionType;
}) {
  const value = opts.amountCents !== undefined ? opts.amountCents / 100 : undefined;
  push({
    event: suffixForMode("donation_completed"),
    transaction_id: opts.transactionId,
    session_id: opts.transactionId,
    value,
    amount_usd: value,
    currency: "USD",
    frequency: opts.frequency,
    donor_type: opts.donorType,
    contribution_type: opts.contributionType,
    is_test: isTestModeStripe(),
  });
}

/**
 * SEGMENTATION event — fires IN ADDITION to donation_completed for
 * organization donors. Use for audiences + secondary KPIs, NOT for
 * conversion counting. Do not configure as a primary Google Ads conversion.
 */
export function trackOrganizationDonationCompleted(opts: {
  transactionId: string;
  amountCents?: number;
  frequency?: Frequency;
  contributionType?: ContributionType;
}) {
  const value = opts.amountCents !== undefined ? opts.amountCents / 100 : undefined;
  push({
    event: suffixForMode("organization_donation_completed"),
    transaction_id: opts.transactionId,
    session_id: opts.transactionId,
    value,
    amount_usd: value,
    currency: "USD",
    frequency: opts.frequency,
    donor_type: "organization",
    contribution_type: opts.contributionType,
    is_test: isTestModeStripe(),
  });
}

/**
 * Onboarding milestone — fires on the first verified subscription invoice.
 * Not a primary conversion. Renewal invoices do not re-fire.
 */
export function trackDonationSubscriptionStarted(opts: {
  transactionId: string;
  amountCents?: number;
  donorType?: DonorType;
  contributionType?: ContributionType;
}) {
  const value = opts.amountCents !== undefined ? opts.amountCents / 100 : undefined;
  push({
    event: suffixForMode("donation_subscription_started"),
    transaction_id: opts.transactionId,
    session_id: opts.transactionId,
    value,
    amount_usd: value,
    currency: "USD",
    frequency: "monthly",
    donor_type: opts.donorType,
    contribution_type: opts.contributionType,
    is_test: isTestModeStripe(),
  });
}

/**
 * Fires when a major-gift inquiry is submitted via the partner form. No
 * donor identity or organization details. Secondary — not a primary
 * donation conversion.
 */
export function trackMajorGiftInquirySubmitted() {
  push({ event: "major_gift_inquiry_submitted" });
}

/**
 * Fires when a user clicks a mailto: link anywhere on the site. Attached
 * via a global click listener in pages/_app.tsx. SECONDARY only — do
 * NOT configure as a primary donation conversion or qualified lead.
 *
 * NEVER include the email address itself, donor name, or any PII — only
 * the routing category (donations / help / info / other) and page path.
 */
export function trackEmailContact(opts: {
  inbox: Inbox;
  page?: string;
}) {
  push({
    event: "email_contact",
    inbox: opts.inbox,
    page: opts.page,
  });
}

/**
 * Fires once per page visit when the user first plays the mission video.
 * SECONDARY engagement signal — do NOT mark as a GA4 key event or
 * Google Ads primary conversion. The donation funnel's primary
 * conversion remains `donation_completed`.
 *
 * `video_language` reflects the audio track that plays, not the UI
 * locale. The approved mission video exists only in English today.
 */
export function trackMissionVideoPlay(opts: {
  videoName: string;
  videoLanguage: string;
  pagePath: string;
}) {
  push({
    event: "mission_video_play",
    video_name: opts.videoName,
    video_language: opts.videoLanguage,
    page_path: opts.pagePath,
  });
}

/** Fires when the mission video reaches the end. Secondary — not a conversion. */
export function trackMissionVideoComplete(opts: {
  videoName: string;
  videoLanguage: string;
  pagePath: string;
}) {
  push({
    event: "mission_video_complete",
    video_name: opts.videoName,
    video_language: opts.videoLanguage,
    page_path: opts.pagePath,
  });
}

/** Fires when a participant starts an application. Carries no selection or PII. */
export function trackApplyStarted() {
  push({ event: "apply_started" });
}

/**
 * Fires once per opportunity-detail page view.
 *
 * Carries NO slug, NO disability-related information, NO applicant
 * identifiers (amendment §10). Opportunity slugs are themselves sensitive
 * — e.g. a slug like "adaptive-swimming-autism" could categorize a visitor
 * by a disability-related interest, which must never leave the site in
 * an analytics payload per the spec §5.4 and privacy constraints. Keep
 * this event generic. If per-opportunity segmentation is later required
 * for programmatic reasons, route it through server-side reporting from
 * DynamoDB, not GA/Ads.
 */
export function trackOpportunityViewed() {
  push({ event: "opportunity_viewed" });
}

/**
 * Fires on first field interaction with the opportunity application
 * form. Same privacy posture as trackOpportunityViewed — no slug, no
 * identifiers. No-op in production due to the sensitive-route GTM gate
 * in `_document.tsx`.
 */
export function trackOpportunityApplicationStarted() {
  push({ event: "opportunity_application_started" });
}

/**
 * Fires on backend-confirmed application submission. Same privacy
 * posture. No slug, no applicant data. No-op in production due to the
 * sensitive-route GTM gate.
 */
export function trackOpportunityApplicationSubmitted() {
  push({ event: "opportunity_application_submitted" });
}

/** Fires on successful backend-confirmed submit. Carries no selection or PII. */
export function trackApplySubmitted() {
  push({ event: "apply_submitted" });
}

export function trackVolunteerApplication() {
  push({ event: "volunteer_application_submitted" });
}

export function trackPartnerInquiry() {
  push({ event: "partner_inquiry_submitted" });
}
