/**
 * Thin client for the BSUSA submissions API.
 * - POST /apply, /volunteer, /partner
 *
 * The endpoint comes from NEXT_PUBLIC_SUBMISSIONS_API_URL set at build time.
 *
 * Production builds ALWAYS require the backend. When the env var is unset in
 * a production build, submitForm returns a generic configured=true/ok=false
 * error — callers show an error, NOT a success panel. This is deliberate:
 * a successful submission must represent a successful DynamoDB write.
 *
 * Non-production builds (NODE_ENV !== 'production') OR builds that opt in via
 * NEXT_PUBLIC_ALLOW_PREVIEW_MODE=true are allowed to hit the preview path,
 * which lets local dev + staging exercise the UI without a live backend.
 */

export type SubmissionType = 'apply' | 'volunteer' | 'partner';

export interface SubmitResult {
  ok: boolean;
  /** True iff the request reached a real backend (production never returns false here). */
  configured: boolean;
  /** True iff we are deliberately running in preview/no-backend mode (never true in prod). */
  preview?: boolean;
  id?: string;
  error?: string;
}

const MAX_BODY_BYTES = 64 * 1024;

function previewModeAllowed(): boolean {
  if (process.env.NEXT_PUBLIC_ALLOW_PREVIEW_MODE === 'true') return true;
  return process.env.NODE_ENV !== 'production';
}

export async function submitForm(type: SubmissionType, payload: unknown): Promise<SubmitResult> {
  const base = process.env.NEXT_PUBLIC_SUBMISSIONS_API_URL;
  if (!base) {
    if (previewModeAllowed()) {
      return { ok: true, configured: false, preview: true };
    }
    return { ok: false, configured: true, error: 'service_unavailable' };
  }

  const body = JSON.stringify(payload);
  if (body.length > MAX_BODY_BYTES) {
    return { ok: false, configured: true, error: 'payload_too_large' };
  }

  try {
    const res = await fetch(`${base}/${type}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!res.ok) {
      return { ok: false, configured: true, error: data.error || `http_${res.status}` };
    }
    return { ok: true, configured: true, id: data.id };
  } catch {
    return { ok: false, configured: true, error: 'network_error' };
  }
}
