/**
 * Program preselection handoff between program pages and /apply/.
 *
 * Uses sessionStorage, NOT a URL query parameter. The GTM auto-page_view
 * event captures `?program=<slug>` before any client-side code can strip
 * it, which would leak the participant's program interest (including
 * potentially sensitive categories like emotional-support) to analytics.
 * Keeping the slug off the URL avoids that leakage entirely.
 */
const KEY = "bsusa_apply_preselect";

export function setApplyPreselect(slug: string) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(KEY, slug);
  } catch {
    // Private mode or quota — silently ignore; apply page just won't preselect.
  }
}

export function consumeApplyPreselect(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const v = window.sessionStorage.getItem(KEY) || undefined;
    if (v) window.sessionStorage.removeItem(KEY);
    return v;
  } catch {
    return undefined;
  }
}
