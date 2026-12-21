import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * React context for the admin sign-in state.
 *
 * Stores the Google ID token in MEMORY ONLY — never in localStorage,
 * sessionStorage, or any cookie. A page refresh clears the context and
 * re-triggers the Google Identity Services prompt via `useRequireAuth`.
 *
 * The backend authorizer Lambda is the source of truth for whether the
 * token is actually valid (`google-auth-library.verifyIdToken()` +
 * SSM allowlist check + optional `hd` claim match). This context
 * cares about three things:
 *   1. Get the current token so API calls can attach it as Bearer.
 *   2. Expose a "sign in" trigger that renders Google's button.
 *   3. Expose a "sign out" that drops the in-memory token and
 *      re-prompts.
 */

interface IdTokenPayload {
  email?: string;
  name?: string;
  picture?: string;
  exp?: number;
  hd?: string;
  email_verified?: boolean;
}

interface AdminAuthValue {
  /** Current token string, or null when signed out. */
  idToken: string | null;
  /** Decoded (but NOT verified) payload — email + name for UI only. The backend re-verifies on every call. */
  profile: IdTokenPayload | null;
  /** Programmatically bounce the user to re-sign-in (e.g. on 401). */
  signOut: () => void;
  /** Called by the sign-in page after GIS delivers a credential. */
  acceptCredential: (jwt: string) => void;
  /** Deliberate "please try again" trigger; also wipes current state. */
  reset: () => void;
}

const AdminAuthContext = createContext<AdminAuthValue | null>(null);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [idToken, setIdToken] = useState<string | null>(null);

  // E2E fixture — tree-shaken out of production bundles by Next's
  // dead-code elimination (NODE_ENV === 'production' becomes a
  // compile-time constant). Playwright sets `window.__e2e_admin_token`
  // via addInitScript BEFORE the app mounts; this hook promotes it to
  // the auth context so admin screens render without Google sign-in.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    if (typeof window === 'undefined') return;
    const w = window as unknown as { __e2e_admin_token?: string };
    if (w.__e2e_admin_token) setIdToken(w.__e2e_admin_token);
  }, []);

  const profile = useMemo(() => (idToken ? decodeJwtClaimsUnsafe(idToken) : null), [idToken]);

  const signOut = useCallback(() => {
    setIdToken(null);
    if (typeof window !== 'undefined' && (window as unknown as { google?: { accounts?: { id?: { disableAutoSelect?: () => void } } } }).google?.accounts?.id?.disableAutoSelect) {
      try {
        (window as unknown as { google: { accounts: { id: { disableAutoSelect: () => void } } } }).google.accounts.id.disableAutoSelect();
      } catch {
        /* GIS not loaded yet */
      }
    }
  }, []);

  const acceptCredential = useCallback((jwt: string) => {
    setIdToken(jwt);
  }, []);

  // Automatic expiry check: if the decoded exp is in the past (plus 1min
  // skew), drop the token so the UI bounces to re-sign-in. The backend
  // would reject expired tokens anyway, but detecting client-side avoids
  // a confusing 401 on the next API call.
  useEffect(() => {
    if (!idToken || !profile?.exp) return;
    const nowSec = Math.floor(Date.now() / 1000);
    const remainingSec = profile.exp - nowSec;
    if (remainingSec <= 0) {
      setIdToken(null);
      return;
    }
    // Set a timeout for the exact expiry moment (+1s buffer).
    const timer = setTimeout(() => setIdToken(null), (remainingSec + 1) * 1000);
    return () => clearTimeout(timer);
  }, [idToken, profile?.exp]);

  const value = useMemo<AdminAuthValue>(
    () => ({ idToken, profile, signOut, acceptCredential, reset: signOut }),
    [idToken, profile, signOut, acceptCredential],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    // This happens if a component is accidentally mounted outside the
    // AdminAuthProvider tree. Fail loudly so the author fixes it.
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}

/** Helper that returns the two client-call shape fields the admin API wrapper expects. */
export function useAuthed() {
  const { idToken, signOut } = useAdminAuth();
  return useMemo(
    () => ({
      getIdToken: () => idToken,
      onUnauthorized: signOut,
    }),
    [idToken, signOut],
  );
}

/**
 * Decode the JWT body (base64url) and return the parsed claims.
 *
 * SECURITY NOTE: This DOES NOT verify the signature. It's safe for UI
 * display only — showing the admin's name + email in the header after
 * sign-in. Every API call hits the backend authorizer which does the
 * real cryptographic verification via `google-auth-library`.
 */
function decodeJwtClaimsUnsafe(jwt: string): IdTokenPayload | null {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;
    const payload = parts[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const padded = payload + '='.repeat((4 - (payload.length % 4)) % 4);
    const decoded = typeof atob === 'function' ? atob(padded) : '';
    return JSON.parse(decoded);
  } catch {
    return null;
  }
}
