import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { X } from 'lucide-react';
import { useDict, useLocaleHref } from '../lib/i18n';
import { isSensitivePathname } from '../pages/_document';
import {
  loadConsent,
  saveConsent,
  applyConsentState,
  loadGtmIfConsented,
  clearGoogleCookies,
  ACCEPT_ALL_STATE,
  REJECT_ALL_STATE,
  type ConsentState,
} from '../lib/consent';

/**
 * Global cookie-consent UI — compact bottom banner on first visit,
 * preferences modal on demand (banner "Preferences" button + footer
 * "Cookie settings" link).
 *
 * Mount pattern: rendered once from pages/_app.tsx and gated on
 * `!isSensitivePathname(router.pathname)` so the banner never shows on
 * /admin, /opportunities, or /stories/submit — those routes already
 * suppress GTM at the server level, so there's nothing to consent to.
 *
 * Operator can re-open the preferences modal from anywhere by
 * dispatching the `bsusa:open-cookie-settings` CustomEvent (used by
 * the footer link). This keeps the modal state local without a
 * global store.
 */
export default function CookieConsent() {
  const router = useRouter();
  const dict = useDict();
  const href = useLocaleHref();
  const t = dict.cookies;
  // Self-gate: never render on sensitive routes. The banner wouldn't
  // make sense on /admin, /opportunities/*, /stories/submit/* — GTM is
  // already server-suppressed there and there's nothing to consent to.
  // Checked at every render + at the window.location level (client-side
  // route transitions) so a soft navigation into a sensitive route
  // dismisses the banner too.
  const sensitive = isSensitivePathname(router.pathname) ||
    (typeof window !== 'undefined' && isSensitivePathname(window.location.pathname));

  // `decided` tracks whether the stored record exists at mount. Null =
  // no decision → show banner. Any state object = decision made.
  const [decided, setDecided] = useState<ConsentState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [draft, setDraft] = useState<ConsentState>(REJECT_ALL_STATE);
  // Live-region message for a11y after save/withdraw.
  const [liveMessage, setLiveMessage] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);

  // Hydrate from storage + apply stored consent to gtag immediately.
  // If the returning visitor already granted at least one category,
  // lazily inject the GTM container now (Basic Consent Mode).
  useEffect(() => {
    const stored = loadConsent();
    if (stored) {
      applyConsentState(stored);
      loadGtmIfConsented(stored);
      setDecided(stored);
      setDraft(stored);
    }
    setHydrated(true);
  }, []);

  // Re-open preferences from the footer link.
  useEffect(() => {
    function onOpen() {
      setDraft(decided || REJECT_ALL_STATE);
      setShowPrefs(true);
    }
    window.addEventListener('bsusa:open-cookie-settings', onOpen);
    return () => window.removeEventListener('bsusa:open-cookie-settings', onOpen);
  }, [decided]);

  const persist = useCallback((state: ConsentState, wasPreviouslyGranted: ConsentState | null) => {
    saveConsent(state);
    applyConsentState(state);
    // If any previously-granted category is now denied, treat as
    // withdrawal: clear Google cookies that were set under consent.
    const wasGranted = wasPreviouslyGranted && (wasPreviouslyGranted.analytics || wasPreviouslyGranted.adMeasurement);
    const nowGranted = state.analytics || state.adMeasurement;
    if (wasGranted && (!nowGranted || (wasPreviouslyGranted.analytics && !state.analytics) || (wasPreviouslyGranted.adMeasurement && !state.adMeasurement))) {
      clearGoogleCookies();
      setLiveMessage(t.withdrawn);
    } else {
      setLiveMessage(t.updated);
    }
    // If the visitor just granted their first category, lazily inject
    // the GTM loader now. Idempotent — repeat grants are no-ops.
    loadGtmIfConsented(state);
    setDecided(state);
    setShowPrefs(false);
  }, [t.updated, t.withdrawn]);

  function onAcceptAll() {
    persist(ACCEPT_ALL_STATE, decided);
  }
  function onRejectAll() {
    persist(REJECT_ALL_STATE, decided);
  }
  function onOpenPrefs() {
    setDraft(decided || REJECT_ALL_STATE);
    setShowPrefs(true);
  }
  function onSavePrefs() {
    persist(draft, decided);
  }

  // Focus-trap the prefs modal when it opens; return focus to the
  // trigger on close. Keyboard: Esc closes. Tab wraps.
  useEffect(() => {
    if (!showPrefs) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const node = dialogRef.current;
    if (!node) return;
    const focusable = Array.from(node.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'));
    focusable[0]?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowPrefs(false);
        return;
      }
      if (e.key !== 'Tab' || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      previouslyFocused?.focus();
    };
  }, [showPrefs]);

  // Don't render anything server-side or until we know whether a
  // decision exists. Prevents flash-of-banner for returning visitors.
  if (!hydrated) return null;
  if (sensitive) return null;

  const showBanner = decided === null && !showPrefs;

  return (
    <>
      {/* Live region for a11y announcement — stays mounted so AT picks up the update. */}
      <div aria-live="polite" role="status" className="sr-only">{liveMessage}</div>

      {showBanner && (
        <div
          role="region"
          aria-label={t.banner.ariaLabel}
          className="fixed inset-x-0 bottom-0 z-40 bg-white border-t border-line shadow-[0_-4px_24px_rgba(12,39,72,0.08)]"
        >
          <div className="container-page py-4 flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="flex flex-col gap-1 min-w-0 md:max-w-[640px]">
              <h2 className="text-[15px] font-extrabold text-navy">{t.banner.heading}</h2>
              <p className="text-[13px] leading-relaxed text-slate">
                {t.banner.body}{' '}
                <Link href={href('/privacy')} className="text-navy underline decoration-accent underline-offset-2 hover:text-red">
                  {t.banner.privacyLinkLabel}
                </Link>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onRejectAll}
                className="px-4 py-2 rounded-full text-[13px] font-bold text-navy border border-line hover:border-navy hover:bg-mist focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {t.banner.rejectAll}
              </button>
              <button
                type="button"
                onClick={onOpenPrefs}
                className="px-4 py-2 rounded-full text-[13px] font-bold text-navy border border-line hover:border-navy hover:bg-mist focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {t.banner.preferences}
              </button>
              <button
                type="button"
                onClick={onAcceptAll}
                className="px-4 py-2 rounded-full text-[13px] font-bold text-white bg-accent hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-navy"
              >
                {t.banner.acceptAll}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrefs && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-0 md:p-6"
          onClick={(e) => { if (e.target === e.currentTarget) setShowPrefs(false); }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cookie-prefs-heading"
            className="bg-white md:rounded-2xl w-full max-w-[560px] flex flex-col max-h-[90vh] overflow-hidden"
          >
            <header className="flex items-center justify-between px-5 py-4 border-b border-line">
              <h2 id="cookie-prefs-heading" className="text-[17px] font-extrabold text-navy">
                {t.preferences.heading}
              </h2>
              <button
                type="button"
                onClick={() => setShowPrefs(false)}
                aria-label={t.preferences.close}
                className="p-1 text-slate hover:text-navy rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </header>

            <div className="overflow-y-auto px-5 py-4 flex flex-col gap-4">
              <p className="text-[13px] text-slate">{t.preferences.intro}</p>

              <CategoryRow
                name={t.preferences.categories.essential.name}
                description={t.preferences.categories.essential.description}
                value={true}
                locked
              />
              <CategoryRow
                name={t.preferences.categories.analytics.name}
                description={t.preferences.categories.analytics.description}
                value={draft.analytics}
                onChange={(v) => setDraft((prev) => ({ ...prev, analytics: v }))}
              />
              <CategoryRow
                name={t.preferences.categories.advertising.name}
                description={t.preferences.categories.advertising.description}
                value={draft.adMeasurement}
                onChange={(v) => setDraft((prev) => ({ ...prev, adMeasurement: v }))}
              />

              <p className="text-[12px] text-slate/80">
                <Link href={href('/privacy')} className="text-navy underline decoration-accent underline-offset-2 hover:text-red">
                  {t.preferences.privacyLinkLabel}
                </Link>
              </p>
            </div>

            <footer className="flex items-center justify-end gap-2 px-5 py-4 border-t border-line">
              <button
                type="button"
                onClick={() => setShowPrefs(false)}
                className="px-4 py-2 rounded-full text-[13px] font-bold text-navy border border-line hover:border-navy hover:bg-mist focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                {t.preferences.cancel}
              </button>
              <button
                type="button"
                onClick={onSavePrefs}
                className="px-4 py-2 rounded-full text-[13px] font-bold text-white bg-accent hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-navy"
              >
                {t.preferences.savePreferences}
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}

function CategoryRow({
  name,
  description,
  value,
  onChange,
  locked,
}: {
  name: string;
  description: string;
  value: boolean;
  onChange?: (v: boolean) => void;
  locked?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 bg-mist rounded-xl px-4 py-3">
      <div className="flex flex-col gap-1 min-w-0">
        <div className="text-[14px] font-bold text-navy">{name}</div>
        <div className="text-[12px] text-slate leading-relaxed">{description}</div>
      </div>
      <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
        <input
          type="checkbox"
          checked={value}
          disabled={locked}
          onChange={(e) => onChange?.(e.target.checked)}
          className="sr-only peer"
          aria-label={name}
        />
        <span
          className={`w-10 h-6 rounded-full transition-colors
            ${locked ? 'bg-accent opacity-80' : value ? 'bg-accent' : 'bg-line'}
            peer-focus-visible:ring-2 peer-focus-visible:ring-navy`}
          aria-hidden="true"
        />
        <span
          className={`absolute left-[3px] top-[3px] w-[18px] h-[18px] bg-white rounded-full transition-transform
            ${value ? 'translate-x-4' : 'translate-x-0'}`}
          aria-hidden="true"
        />
      </label>
    </div>
  );
}
