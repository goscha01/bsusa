import React, { useEffect, useRef, useState } from 'react';
import { Shield, AlertCircle } from 'lucide-react';
import { useAdminAuth } from '../../lib/admin/auth';

const GIS_SRC = 'https://accounts.google.com/gsi/client';

/**
 * Sign-in panel that renders Google's official "Sign in with Google"
 * button via Google Identity Services. The GIS script is loaded on
 * demand — it is NOT injected on non-admin pages.
 *
 * On successful sign-in GIS delivers a JWT (Google ID token) via the
 * `callback` function. We pass the JWT verbatim to the AdminAuthProvider;
 * the backend authorizer Lambda does the real cryptographic verification
 * on every API call using `google-auth-library`.
 *
 * `NEXT_PUBLIC_GOOGLE_CLIENT_ID` must be set at build time (via the GH
 * Actions secret documented in infra/google-oauth-setup-guide.md).
 * When unset, the panel renders a placeholder telling the admin to
 * complete the operator setup.
 */
export function AdminSignInPanel() {
  const auth = useAdminAuth();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unconfigured' | 'error'>('loading');

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!clientId) {
      setStatus('unconfigured');
      return;
    }
    let cancelled = false;
    loadGis()
      .then(() => {
        if (cancelled) return;
        const g = (window as unknown as GoogleGlobal).google;
        if (!g?.accounts?.id || !buttonRef.current) {
          setStatus('error');
          return;
        }
        g.accounts.id.initialize({
          client_id: clientId,
          callback: (response: { credential?: string }) => {
            if (response.credential) auth.acceptCredential(response.credential);
          },
          auto_select: false,
          cancel_on_tap_outside: false,
          itp_support: true,
          use_fedcm_for_prompt: true,
        });
        g.accounts.id.renderButton(buttonRef.current, {
          type: 'standard',
          theme: 'filled_blue',
          size: 'large',
          text: 'signin_with',
          shape: 'pill',
          logo_alignment: 'left',
        });
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [auth, clientId]);

  return (
    <div className="bg-white border border-line rounded-2xl p-8 max-w-[440px] w-full flex flex-col gap-6 shadow-sm">
      <div className="flex items-center gap-3">
        <Shield className="w-7 h-7 text-red" aria-hidden="true" />
        <div>
          <div className="eyebrow text-red">Admin</div>
          <h2 className="text-xl font-extrabold text-navy">Sign in</h2>
        </div>
      </div>
      <p className="text-[14px] leading-relaxed text-slate">
        Only authorized Better Start USA Foundation staff may access this
        interface. Sign in with your authorized BSUSA Workspace account
        (either <span className="font-bold text-navy">@betterstartusa.org</span>{' '}
        or <span className="font-bold text-navy">@bsusa.org</span>).
      </p>

      {/*
        The div below MUST render unconditionally. GIS's renderButton
        attaches its iframe into it; we can't gate it on `status==='ready'`
        because the status transition to 'ready' happens AFTER
        renderButton succeeds, which requires the ref to already be
        attached — classic chicken-and-egg. Hide it with CSS while
        loading instead of unmounting.
      */}
      <div
        ref={buttonRef}
        className="self-start"
        style={status === 'ready' ? undefined : { display: 'none' }}
      />

      {status === 'loading' && (
        <p className="text-[13px] text-slate italic">Loading sign-in…</p>
      )}

      {status === 'unconfigured' && (
        <div className="rounded-lg bg-[#fdecec] border border-red/30 px-3 py-3 text-[13px] text-red flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <strong>Not yet configured</strong>
            <span className="text-slate">
              The Google OAuth Client ID isn't set for this build. Operator:
              complete the setup in{' '}
              <code className="text-[12px] bg-mist px-1 py-0.5 rounded">
                infra/google-oauth-setup-guide.md
              </code>{' '}
              and redeploy.
            </span>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="rounded-lg bg-[#fdecec] border border-red/30 px-3 py-3 text-[13px] text-red flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>Couldn't load Google Identity Services. Please refresh.</span>
        </div>
      )}

      <p className="text-[11px] text-slate/80 leading-snug">
        This interface shows real applicant data. Sign out when you're
        done. Sessions expire after one hour and never persist across
        browser restarts.
      </p>
    </div>
  );
}

// ── GIS loader singleton ─────────────────────────────────────────

let gisPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('ssr'));
  if ((window as unknown as GoogleGlobal).google?.accounts?.id) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('gis_load_failed')));
      return;
    }
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('gis_load_failed'));
    document.head.appendChild(s);
  });
  return gisPromise;
}

interface GoogleGlobal {
  google?: {
    accounts?: {
      id?: {
        initialize: (opts: Record<string, unknown>) => void;
        renderButton: (target: HTMLElement, opts: Record<string, unknown>) => void;
        prompt?: () => void;
        disableAutoSelect?: () => void;
      };
    };
  };
}
