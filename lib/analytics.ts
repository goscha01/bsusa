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
 * `donation_completed` is the canonical "a donation was confirmed" event
 * and fires for EVERY verified donation (individual + organization,
 * one-time + monthly). Google Ads / GA4 primary conversions should be
 * configured on THIS event only.
 *
 * `organization_donation_completed` is a SEGMENTATION event that fires
 * IN ADDITION for corporate donors — use it for custom audiences,
 * secondary KPI dashboards, and bid adjustments on the corporate-giving
 * campaign. DO NOT configure it as a primary conversion or it will
 * double-count org donations.
 *
 * `donation_subscription_started` fires IN ADDITION on the first verified
 * subscription invoice. Treat it as an onboarding milestone, not a primary
 * conversion. Renewal invoices do NOT re-fire this event.
 */

import type {
  ContributionType,
  DonorType,
  Frequency,
} from "./donation";

type DataLayerEvent = {
  event: string;
  // Allowed non-PII fields:
  amount_usd?: number;
  frequency?: Frequency;
  campaign?: string;
  donor_type?: DonorType;
  contribution_type?: ContributionType;
  // Stripe session id is a stable identifier but not PII.
  session_id?: string;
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
    // Opportunistic GC: scan up to 20 keys, delete any past TTL.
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
    event: "donation_checkout_initiated",
    amount_usd: opts.amountCents / 100,
    frequency: opts.frequency,
    donor_type: opts.donorType,
    contribution_type: opts.contributionType,
    campaign: opts.campaign,
  });
}

/**
 * Canonical "donation confirmed" event. Fires for every verified payment.
 * Google Ads primary conversions should be set on THIS event only.
 */
export function trackDonationCompleted(opts: {
  sessionId?: string;
  amountCents?: number;
  frequency?: Frequency;
  donorType?: DonorType;
  contributionType?: ContributionType;
}) {
  push({
    event: "donation_completed",
    session_id: opts.sessionId,
    amount_usd: opts.amountCents !== undefined ? opts.amountCents / 100 : undefined,
    frequency: opts.frequency,
    donor_type: opts.donorType,
    contribution_type: opts.contributionType,
  });
}

/**
 * SEGMENTATION event — fires IN ADDITION to donation_completed for
 * organization donors. Use for audiences + secondary KPIs, NOT for
 * conversion counting. Do not configure as a primary Google Ads conversion.
 */
export function trackOrganizationDonationCompleted(opts: {
  sessionId?: string;
  amountCents?: number;
  frequency?: Frequency;
  contributionType?: ContributionType;
}) {
  push({
    event: "organization_donation_completed",
    session_id: opts.sessionId,
    amount_usd: opts.amountCents !== undefined ? opts.amountCents / 100 : undefined,
    frequency: opts.frequency,
    donor_type: "organization",
    contribution_type: opts.contributionType,
  });
}

/**
 * Onboarding milestone — fires on the first verified subscription invoice.
 * Not a primary conversion. Renewal invoices do not re-fire.
 */
export function trackDonationSubscriptionStarted(opts: {
  sessionId?: string;
  amountCents?: number;
  donorType?: DonorType;
  contributionType?: ContributionType;
}) {
  push({
    event: "donation_subscription_started",
    session_id: opts.sessionId,
    amount_usd: opts.amountCents !== undefined ? opts.amountCents / 100 : undefined,
    frequency: "monthly",
    donor_type: opts.donorType,
    contribution_type: opts.contributionType,
  });
}

/**
 * Fires when a major-gift inquiry is submitted via the partner form. No
 * donor identity or organization details.
 */
export function trackMajorGiftInquirySubmitted() {
  push({ event: "major_gift_inquiry_submitted" });
}

/** Fires when a participant starts an application. Carries no selection or PII. */
export function trackApplyStarted() {
  push({ event: "apply_started" });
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
