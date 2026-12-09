/**
 * BSUSA GTM dataLayer helpers.
 *
 * Never put payment details, donor email, full name, participant PII,
 * selected program slugs, or assessment answers into dataLayer. Program
 * slugs can themselves be sensitive (e.g. Emotional Well-being) so apply
 * events carry no payload.
 */

type DataLayerEvent = {
  event: string;
  // Allowed non-PII fields:
  amount_usd?: number;
  frequency?: "one_time" | "monthly";
  campaign?: string;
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
  frequency: "one_time" | "monthly";
  campaign?: string;
}) {
  push({
    event: "donation_checkout_initiated",
    amount_usd: opts.amountCents / 100,
    frequency: opts.frequency,
    campaign: opts.campaign,
  });
}

export function trackDonationCompleted(opts: { sessionId?: string }) {
  push({
    event: "donation_completed",
    session_id: opts.sessionId,
  });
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
