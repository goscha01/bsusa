/**
 * Shared types + constants for the donation flow.
 * Kept frontend-safe (no node imports). Backend validators in
 * donation-backend/checkout.mjs enforce the same shape authoritatively —
 * the browser copy is for UX only.
 */

export type Frequency = "one_time" | "monthly";
export type DonorType = "individual" | "organization";
export type ContributionType = "charitable_donation" | "corporate_sponsorship";

export const INDIVIDUAL_PRESETS = [25, 50, 100, 250, 500] as const;
export const ORGANIZATION_PRESETS = [500, 1000, 2500, 5000, 10000] as const;

export const INDIVIDUAL_MIN = 5;
export const INDIVIDUAL_MAX = 25_000;
export const ORGANIZATION_MIN = 100;
export const ORGANIZATION_MAX = 10_000;
export const MAJOR_GIFT_THRESHOLD = 10_000;

export const DEFAULT_INDIVIDUAL = 100;
export const DEFAULT_ORGANIZATION = 1_000;

export interface MailingAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface OrganizationDetails {
  legalName: string;
  contactName: string;
  receiptEmail: string;
  mailingAddress: MailingAddress;
  website?: string;
  ein?: string;
  phone?: string;
  designatedProgram?: string;
  poReference?: string;
}

export interface Attribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  gclid?: string;
}

export interface DonationCheckoutRequest {
  amount: number; // cents
  frequency: Frequency;
  donorType: DonorType;
  contributionType: ContributionType;
  email?: string;
  organization?: OrganizationDetails;
  attribution?: Attribution;
  // Legacy — preserved so the existing individual flow keeps sending them.
  source?: string;
  campaign?: string;
}
