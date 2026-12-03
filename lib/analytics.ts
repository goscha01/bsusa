/**
 * BSUSA GTM dataLayer helpers.
 *
 * Never put payment details, full donor email, full name, or any
 * participant PII into dataLayer. Only pass what GTM/GA4 needs to
 * attribute a conversion (event name, anonymized amount, campaign).
 */

type DataLayerEvent = {
  event: string;
  // Allowed non-PII fields:
  amount_usd?: number;
  frequency?: "one_time" | "monthly";
  campaign?: string;
  // Stripe session id is a stable identifier but not PII.
  session_id?: string;
  // Program interest selected (for registration events).
  interests?: string[];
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

export function trackParticipantRegistered(opts: {
  interests: string[];
}) {
  push({
    event: "participant_registered",
    interests: opts.interests,
  });
}

export function trackVolunteerApplication() {
  push({ event: "volunteer_application_submitted" });
}

export function trackPartnerInquiry() {
  push({ event: "partner_inquiry_submitted" });
}
