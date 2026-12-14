import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, AlertCircle, ShieldCheck, X, Building2, User } from "lucide-react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { trackDonationCheckoutInitiated } from "../lib/analytics";
import {
  DEFAULT_INDIVIDUAL,
  DEFAULT_ORGANIZATION,
  INDIVIDUAL_MAX,
  INDIVIDUAL_MIN,
  INDIVIDUAL_PRESETS,
  MAJOR_GIFT_THRESHOLD,
  ORGANIZATION_MAX,
  ORGANIZATION_MIN,
  ORGANIZATION_PRESETS,
  type Attribution,
  type ContributionType,
  type DonationCheckoutRequest,
  type DonorType,
  type Frequency,
  type OrganizationDetails,
} from "../lib/donation";

interface Props {
  initialDonorType?: DonorType;
  attribution?: Attribution;
}

function isConfigured(): boolean {
  return (
    !!process.env.NEXT_PUBLIC_DONATION_API_URL &&
    !!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
  );
}

function isTestMode(): boolean {
  const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";
  return pk.startsWith("pk_test_");
}

/** Build identifier — changing this value forces a new webpack chunk hash
 *  so browsers that cached a pre-rotation (pk_live) bundle at the same
 *  filename are retired. Change it any time the Stripe key rotates. */
export const DONATION_FORM_BUILD = "2026-12-14-pktest-v3" as const;

const stripePromise: Promise<Stripe | null> | null = (() => {
  const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (typeof window !== "undefined") {
    (window as unknown as Record<string, string>).__BSUSA_DONATION_BUILD = DONATION_FORM_BUILD;
  }
  return pk ? loadStripe(pk) : null;
})();

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA",
  "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM",
  "NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA",
  "WV","WI","WY","PR","VI","GU","AS","MP",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function DonationForm({ initialDonorType = "individual", attribution }: Props) {
  const configured = useMemo(isConfigured, []);
  const testMode = useMemo(isTestMode, []);

  const [donorType, setDonorType] = useState<DonorType>(initialDonorType);
  const [contributionType, setContributionType] = useState<ContributionType>("charitable_donation");
  const [frequency, setFrequency] = useState<Frequency>("one_time");
  const [amountInput, setAmountInput] = useState<string>(String(DEFAULT_INDIVIDUAL));
  const [email, setEmail] = useState<string>("");

  // Organization-only
  const [orgName, setOrgName] = useState("");
  const [contactName, setContactName] = useState("");
  const [addrLine1, setAddrLine1] = useState("");
  const [addrLine2, setAddrLine2] = useState("");
  const [addrCity, setAddrCity] = useState("");
  const [addrState, setAddrState] = useState("");
  const [addrPostal, setAddrPostal] = useState("");
  const [orgWebsite, setOrgWebsite] = useState("");
  const [orgEin, setOrgEin] = useState("");
  const [orgPhone, setOrgPhone] = useState("");
  const [designatedProgram, setDesignatedProgram] = useState("");
  const [poReference, setPoReference] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);

  const isOrg = donorType === "organization";
  const presets = isOrg ? ORGANIZATION_PRESETS : INDIVIDUAL_PRESETS;
  const min = isOrg ? ORGANIZATION_MIN : INDIVIDUAL_MIN;
  const max = isOrg ? ORGANIZATION_MAX : INDIVIDUAL_MAX;

  // When toggling donor type, reset amount to the appropriate default.
  const handleDonorTypeChange = useCallback((next: DonorType) => {
    setDonorType(next);
    setAmountInput(String(next === "organization" ? DEFAULT_ORGANIZATION : DEFAULT_INDIVIDUAL));
    if (next === "individual") {
      // Individuals can only make charitable donations through this form.
      setContributionType("charitable_donation");
    }
  }, []);

  const amount = (() => {
    if (amountInput.trim() === "") return null;
    const n = Number.parseFloat(amountInput);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  })();

  const needsMajorGiftFlow = isOrg && (() => {
    const n = Number.parseFloat(amountInput);
    return Number.isFinite(n) && n > MAJOR_GIFT_THRESHOLD;
  })();

  const handleReset = useCallback(() => {
    setClientSecret(null);
    setError(null);
  }, []);

  useEffect(() => {
    if (!clientSecret) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleReset();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [clientSecret, handleReset]);

  const embeddedOptions = useMemo(
    () => ({ clientSecret: clientSecret ?? "" }),
    [clientSecret]
  );

  function validateOrg(): string | null {
    if (!orgName.trim()) return "Legal organization name is required.";
    if (!contactName.trim()) return "Authorized contact name is required.";
    if (!EMAIL_RE.test(email)) return "A valid email for donation acknowledgments is required.";
    if (!addrLine1.trim() || !addrCity.trim() || !addrState.trim() || !addrPostal.trim()) {
      return "Business mailing address (line 1, city, state, postal code) is required.";
    }
    if (orgEin && !/^\d{2}-?\d{7}$/.test(orgEin.trim())) {
      return "EIN must be in the format 12-3456789.";
    }
    if (orgWebsite && !/^https?:\/\//i.test(orgWebsite.trim())) {
      return "Website must start with http:// or https://.";
    }
    return null;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (needsMajorGiftFlow) {
      setError(`For contributions above $${MAJOR_GIFT_THRESHOLD.toLocaleString()} please use the major-gift inquiry below.`);
      return;
    }
    if (!amount) {
      setError(`Enter an amount between $${min.toLocaleString()} and $${max.toLocaleString()}.`);
      return;
    }
    if (frequency === "monthly" && !email) {
      setError("Email is required for monthly giving — Stripe uses it to manage your subscription.");
      return;
    }
    if (isOrg) {
      const orgError = validateOrg();
      if (orgError) {
        setError(orgError);
        return;
      }
    }
    setSubmitting(true);
    try {
      const amountCents = Math.round(amount * 100);
      const organization: OrganizationDetails | undefined = isOrg
        ? {
            legalName: orgName.trim(),
            contactName: contactName.trim(),
            receiptEmail: email.trim(),
            mailingAddress: {
              line1: addrLine1.trim(),
              line2: addrLine2.trim() || undefined,
              city: addrCity.trim(),
              state: addrState.trim(),
              postalCode: addrPostal.trim(),
              country: "US",
            },
            website: orgWebsite.trim() || undefined,
            ein: orgEin.trim() || undefined,
            phone: orgPhone.trim() || undefined,
            designatedProgram: designatedProgram.trim() || undefined,
            poReference: poReference.trim() || undefined,
          }
        : undefined;

      const body: DonationCheckoutRequest = {
        amount: amountCents,
        frequency,
        donorType,
        contributionType: isOrg ? contributionType : "charitable_donation",
        email: email || undefined,
        organization,
        attribution,
        source: attribution?.utmSource || "donate_page",
        campaign: attribution?.utmCampaign || "general",
      };

      const res = await fetch(`${process.env.NEXT_PUBLIC_DONATION_API_URL}/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.clientSecret) {
        if (data?.error === "use_major_gift_flow") {
          setError(`Contributions above $${MAJOR_GIFT_THRESHOLD.toLocaleString()} are handled through the major-gift inquiry below.`);
          return;
        }
        throw new Error(data?.error || "checkout_failed");
      }
      trackDonationCheckoutInitiated({
        amountCents,
        frequency,
        donorType,
        contributionType: body.contributionType,
        campaign: body.campaign,
      });
      setClientSecret(data.clientSecret);
    } catch {
      setError("We couldn't start Stripe Checkout. Please try again or use the contact form.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!configured) {
    return (
      <div className="rounded-xl border border-[#2A3F5F] bg-[#0B1A32] p-4 text-[13px] leading-relaxed text-[#C9D4E5]">
        <p className="font-semibold text-white mb-1">Online giving — coming soon</p>
        <p>
          An online donation form will be published here once our Florida Charitable
          Solicitation registration with the Department of Agriculture and Consumer Services
          is finalized (Florida Statutes §496.405). Until then, we accept gifts by email,
          check, or bank transfer.
        </p>
      </div>
    );
  }

  return (
    <>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {testMode && (
          <div className="rounded-lg bg-[#3a2a0b] border border-[#5a4615] px-3 py-2 text-[12px] text-[#f3dc9a] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              <strong>Test mode.</strong> Payments are not processed. Use Stripe test card 4242 4242 4242 4242.
            </span>
          </div>
        )}

        <div className="flex rounded-full bg-[#0B1A32] p-1 border border-[#2A3F5F]" role="tablist" aria-label="Donor type">
          <button
            type="button"
            role="tab"
            aria-selected={donorType === "individual"}
            onClick={() => handleDonorTypeChange("individual")}
            className={`flex-1 rounded-full py-2 text-sm font-semibold transition inline-flex items-center justify-center gap-1.5 ${
              donorType === "individual" ? "bg-white text-navy" : "text-[#C9D4E5]"
            }`}
          >
            <User className="w-4 h-4" aria-hidden="true" />
            Individual
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={donorType === "organization"}
            onClick={() => handleDonorTypeChange("organization")}
            className={`flex-1 rounded-full py-2 text-sm font-semibold transition inline-flex items-center justify-center gap-1.5 ${
              donorType === "organization" ? "bg-white text-navy" : "text-[#C9D4E5]"
            }`}
          >
            <Building2 className="w-4 h-4" aria-hidden="true" />
            Business
          </button>
        </div>

        <div className="flex rounded-full bg-[#0B1A32] p-1 border border-[#2A3F5F]" role="tablist" aria-label="Donation frequency">
          <button
            type="button"
            role="tab"
            aria-selected={frequency === "one_time"}
            onClick={() => setFrequency("one_time")}
            className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
              frequency === "one_time" ? "bg-white text-navy" : "text-[#C9D4E5]"
            }`}
          >
            One-time
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={frequency === "monthly"}
            onClick={() => setFrequency("monthly")}
            className={`flex-1 rounded-full py-2 text-sm font-semibold transition ${
              frequency === "monthly" ? "bg-white text-navy" : "text-[#C9D4E5]"
            }`}
          >
            Monthly
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Preset amounts">
          {presets.map((p) => {
            const active = amount === p;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setAmountInput(String(p))}
                className={`rounded-lg py-2.5 text-sm font-bold border transition ${
                  active
                    ? "bg-white text-navy border-white"
                    : "bg-transparent text-white border-[#2A3F5F] hover:border-white"
                }`}
              >
                ${p.toLocaleString()}
              </button>
            );
          })}
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[#C9D4E5]">
            Amount <span className="opacity-60 font-normal">(edit directly for a custom gift)</span>
          </span>
          <div className="flex items-center rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus-within:border-white">
            <span className="pl-3 text-[#C9D4E5]">$</span>
            <input
              type="number"
              inputMode="decimal"
              min={min}
              max={max}
              step="1"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={String(isOrg ? DEFAULT_ORGANIZATION : DEFAULT_INDIVIDUAL)}
              className="flex-1 bg-transparent px-2 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
              aria-label="Donation amount in US dollars"
            />
          </div>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[#C9D4E5]">
            {isOrg ? "Acknowledgment email" : "Email"}{" "}
            {isOrg || frequency === "monthly"
              ? <span className="text-red">(required)</span>
              : <span className="opacity-60">(optional — Stripe will also collect it)</span>}
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={isOrg ? "accounting@yourcompany.com" : "you@example.com"}
            required={isOrg || frequency === "monthly"}
            autoComplete="email"
            className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
          />
        </label>

        {isOrg && (
          <fieldset className="flex flex-col gap-3 border-t border-[#2A3F5F] pt-4 mt-1">
            <legend className="sr-only">Organization details</legend>

            <div className="flex flex-col gap-1">
              <label htmlFor="df-org-name" className="text-[12px] font-semibold text-[#C9D4E5]">
                Legal organization name <span className="text-red">(required)</span>
              </label>
              <input
                id="df-org-name"
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
                maxLength={200}
                autoComplete="organization"
                placeholder="e.g. Acme Corporation, Inc."
                className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
              />
              <span className="text-[11px] text-[#C9D4E5]/70">
                Used on the acknowledgment letter — enter the exact legal name as it should appear.
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="df-contact-name" className="text-[12px] font-semibold text-[#C9D4E5]">
                Authorized contact person <span className="text-red">(required)</span>
              </label>
              <input
                id="df-contact-name"
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                required
                maxLength={120}
                autoComplete="name"
                className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-[#C9D4E5]">
                Business mailing address <span className="text-red">(required)</span>
              </span>
              <input
                type="text"
                value={addrLine1}
                onChange={(e) => setAddrLine1(e.target.value)}
                required
                maxLength={120}
                autoComplete="address-line1"
                placeholder="Street address"
                className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
              />
              <input
                type="text"
                value={addrLine2}
                onChange={(e) => setAddrLine2(e.target.value)}
                maxLength={120}
                autoComplete="address-line2"
                placeholder="Suite, floor (optional)"
                className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none mt-2"
              />
              <div className="grid grid-cols-2 gap-2 mt-2">
                <input
                  type="text"
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  required
                  maxLength={80}
                  autoComplete="address-level2"
                  placeholder="City"
                  className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={addrState}
                    onChange={(e) => setAddrState(e.target.value)}
                    required
                    autoComplete="address-level1"
                    aria-label="State"
                    className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-2 py-2.5 text-white focus:outline-none"
                  >
                    <option value="">State</option>
                    {US_STATES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={addrPostal}
                    onChange={(e) => setAddrPostal(e.target.value)}
                    required
                    maxLength={10}
                    autoComplete="postal-code"
                    inputMode="numeric"
                    placeholder="ZIP"
                    className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <details className="rounded-lg border border-[#2A3F5F] bg-[#0B1A32]/60">
              <summary className="px-3 py-2 text-[12px] font-semibold text-[#C9D4E5] cursor-pointer select-none">
                Optional details (website, EIN, phone, program, PO reference)
              </summary>
              <div className="px-3 pb-3 pt-1 flex flex-col gap-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <input
                    type="url"
                    value={orgWebsite}
                    onChange={(e) => setOrgWebsite(e.target.value)}
                    maxLength={200}
                    placeholder="Website (https://…)"
                    className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={orgEin}
                    onChange={(e) => setOrgEin(e.target.value)}
                    maxLength={10}
                    placeholder="EIN (12-3456789)"
                    className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={orgPhone}
                    onChange={(e) => setOrgPhone(e.target.value)}
                    maxLength={30}
                    placeholder="Contact phone"
                    autoComplete="tel"
                    className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={poReference}
                    onChange={(e) => setPoReference(e.target.value)}
                    maxLength={80}
                    placeholder="PO / accounting reference"
                    className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
                  />
                </div>
                <select
                  value={designatedProgram}
                  onChange={(e) => setDesignatedProgram(e.target.value)}
                  aria-label="Designated program"
                  className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white focus:outline-none"
                >
                  <option value="">Designated program (optional)</option>
                  <option value="english">English Language Learning</option>
                  <option value="emotional-support">Emotional Well-being</option>
                  <option value="life-in-america">Life in America</option>
                  <option value="career">Career Development</option>
                  <option value="start-business">Start a Business</option>
                  <option value="buy-business">Buy a Business</option>
                  <option value="greatest-need">Area of greatest need</option>
                </select>
                <p className="text-[11px] leading-relaxed text-[#C9D4E5]/70">
                  Program designation is a donor preference; BSUSA may redirect a gift if a program
                  is fully funded for the period. We will never request a Social Security number.
                </p>
              </div>
            </details>

            <div className="flex flex-col gap-1 pt-1">
              <span className="text-[12px] font-semibold text-[#C9D4E5]">Contribution type</span>
              <div className="flex rounded-full bg-[#0B1A32] p-1 border border-[#2A3F5F]" role="radiogroup" aria-label="Contribution type">
                <button
                  type="button"
                  role="radio"
                  aria-checked={contributionType === "charitable_donation"}
                  onClick={() => setContributionType("charitable_donation")}
                  className={`flex-1 rounded-full py-2 text-[12px] font-semibold transition ${
                    contributionType === "charitable_donation" ? "bg-white text-navy" : "text-[#C9D4E5]"
                  }`}
                >
                  Charitable donation
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={contributionType === "corporate_sponsorship"}
                  onClick={() => setContributionType("corporate_sponsorship")}
                  className={`flex-1 rounded-full py-2 text-[12px] font-semibold transition ${
                    contributionType === "corporate_sponsorship" ? "bg-white text-navy" : "text-[#C9D4E5]"
                  }`}
                >
                  Sponsorship with benefits
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-[#C9D4E5]/70 pt-1">
                {contributionType === "charitable_donation" ? (
                  <>Select this if BSUSA provides <strong>no goods, services, advertising, or other benefits</strong> in return. An IRS-aligned acknowledgment will be emailed to the address above.</>
                ) : (
                  <>Select this if the contribution involves <strong>benefits to the donor</strong> (logo placement, promotional recognition, event entry, etc.). A BSUSA staff member will review and send an acknowledgment describing goods or services provided and any deductible portion.</>
                )}
              </p>
            </div>
          </fieldset>
        )}

        {needsMajorGiftFlow && (
          <div className="rounded-lg border border-sunrise bg-sunrise-tint/10 p-3 text-[12px] text-[#f3dc9a]">
            <p className="font-semibold mb-1">Major gift pathway</p>
            <p className="leading-relaxed">
              Contributions above ${MAJOR_GIFT_THRESHOLD.toLocaleString()} are handled by direct conversation with BSUSA.
              Please complete the <Link href="/partners?category=major-gift" className="underline font-semibold">major-gift inquiry</Link>
              {" "}so we can arrange wire transfer or multi-year commitment paperwork and apply any sponsorship benefits.
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-[#3a0e0e] border border-[#6a2323] px-3 py-2 text-[12px] text-[#f3c7c7] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !amount || needsMajorGiftFlow}
          className="btn-primary text-base py-3.5 mt-1 justify-center disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {submitting ? (
            <>
              <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
              Loading secure checkout…
            </>
          ) : (
            <>Give {amount ? `$${amount.toLocaleString()}` : ""}{frequency === "monthly" ? " / month" : ""}</>
          )}
        </button>

        <p className="text-[11px] leading-relaxed text-[#C9D4E5]/70">
          Tax treatment depends on applicable law and any benefits received. Better Start USA Foundation, Inc. is a
          501(c)(3) public charity (EIN 43-2597508). Consult your tax advisor regarding the deductibility of a
          specific contribution.
        </p>

        <p className="flex items-center gap-1.5 text-[11px] text-[#C9D4E5]/80 leading-snug">
          <ShieldCheck className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />
          Secure checkout by Stripe — you stay on betterstartusa.org. Apple Pay and Google Pay supported where available.
        </p>
      </form>

      {clientSecret && stripePromise && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Complete your donation"
          onClick={handleReset}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 backdrop-blur-sm p-4 sm:p-8"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[520px] rounded-2xl bg-white shadow-2xl my-4 sm:my-8"
          >
            <button
              type="button"
              onClick={handleReset}
              aria-label="Close checkout and change amount"
              className="absolute right-3 top-3 z-10 inline-flex items-center justify-center w-9 h-9 rounded-full bg-white border border-line text-slate hover:text-navy hover:border-navy transition shadow-sm"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="rounded-2xl overflow-hidden">
              <EmbeddedCheckoutProvider stripe={stripePromise} options={embeddedOptions}>
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
