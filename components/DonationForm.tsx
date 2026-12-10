import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, AlertCircle, ShieldCheck, X } from "lucide-react";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { trackDonationCheckoutInitiated } from "../lib/analytics";

const PRESETS = [25, 50, 100, 250, 500];
const DEFAULT = 100;
const MIN = 5;
const MAX = 25000;

type Frequency = "one_time" | "monthly";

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

const stripePromise: Promise<Stripe | null> | null = (() => {
  const pk = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  return pk ? loadStripe(pk) : null;
})();

export default function DonationForm() {
  const configured = useMemo(isConfigured, []);
  const testMode = useMemo(isTestMode, []);

  const [frequency, setFrequency] = useState<Frequency>("one_time");
  const [amountInput, setAmountInput] = useState<string>(String(DEFAULT));
  const [email, setEmail] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);

  const amount = (() => {
    if (amountInput.trim() === "") return null;
    const n = Number.parseFloat(amountInput);
    return Number.isFinite(n) && n >= MIN && n <= MAX ? n : null;
  })();

  const handleReset = useCallback(() => {
    setClientSecret(null);
    setError(null);
  }, []);

  // Lock body scroll + ESC-to-close while the checkout modal is open.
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

  // Options object must be stable so EmbeddedCheckoutProvider doesn't
  // remount on every re-render.
  const embeddedOptions = useMemo(
    () => ({ clientSecret: clientSecret ?? "" }),
    [clientSecret]
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!amount) {
      setError(`Enter an amount between $${MIN} and $${MAX.toLocaleString()}.`);
      return;
    }
    if (frequency === "monthly" && !email) {
      setError("Email is required for monthly giving — Stripe uses it to manage your subscription.");
      return;
    }
    setSubmitting(true);
    try {
      const amountCents = Math.round(amount * 100);
      const res = await fetch(`${process.env.NEXT_PUBLIC_DONATION_API_URL}/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount: amountCents, frequency, email: email || undefined, source: "donate_page" }),
      });
      const data = await res.json();
      if (!res.ok || !data.clientSecret) {
        throw new Error(data?.error || "checkout_failed");
      }
      trackDonationCheckoutInitiated({ amountCents, frequency });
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
          {PRESETS.map((p) => {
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
                ${p}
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
              min={MIN}
              max={MAX}
              step="1"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder={String(DEFAULT)}
              className="flex-1 bg-transparent px-2 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
              aria-label="Donation amount in US dollars"
            />
          </div>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-[#C9D4E5]">
            Email {frequency === "monthly" ? <span className="text-red">(required for monthly)</span> : <span className="opacity-60">(optional — Stripe will also collect it)</span>}
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required={frequency === "monthly"}
            autoComplete="email"
            className="rounded-lg bg-[#0B1A32] border border-[#2A3F5F] focus:border-white px-3 py-2.5 text-white placeholder-[#6B7B99] focus:outline-none"
          />
        </label>

        {error && (
          <div className="rounded-lg bg-[#3a0e0e] border border-[#6a2323] px-3 py-2 text-[12px] text-[#f3c7c7] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button type="submit" disabled={submitting || !amount} className="btn-primary text-base py-3.5 mt-1 justify-center disabled:opacity-60 disabled:cursor-not-allowed">
          {submitting ? (
            <>
              <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
              Loading secure checkout…
            </>
          ) : (
            <>Give {amount ? `$${amount.toLocaleString()}` : ""}{frequency === "monthly" ? " / month" : ""}</>
          )}
        </button>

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
