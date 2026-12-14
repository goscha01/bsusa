/**
 * BSUSA GTM dataLayer helpers.
 *
 * Never put payment details, donor email, full name, participant PII,
 * organization legal name, EIN, mailing address, selected program slugs,
 * or assessment answers into dataLayer. Program slugs can themselves be
 * sensitive (e.g. Emotional Well-being) so apply events carry no payload.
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
 * Fired IN ADDITION to donation_completed for organization donors. Keeps the
 * existing conversion count on donation_completed clean while giving the
 * corporate-giving campaign a dedicated event to bid on. Do not count both
 * as conversions in Google Ads — pick one.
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
 * Fired on the success page when a recurring subscription's first invoice is
 * confirmed paid. Separate from donation_completed so monthly starts can be
 * compared with one-time starts without double-counting.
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
 * Fired when a major-gift inquiry is submitted via the partner form. No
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
