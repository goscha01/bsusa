import React, { useEffect, useState } from 'react';
import { Loader2, AlertCircle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import {
  getComputedImpact,
  listManualMetrics,
  createManualMetric,
  patchManualMetric,
  deleteManualMetric,
  type ComputedImpactMetrics,
  type AdminManualMetric,
} from '../../lib/admin/client';

const LOCALES = ['en', 'ru', 'es'] as const;
type Locale = (typeof LOCALES)[number];

const COMPUTED_LABELS: Record<keyof ComputedImpactMetrics, string> = {
  applicationsReceived: 'Applications received',
  uniqueFamiliesSupported: 'Families supported (status ≥ referred)',
  referralsMade: 'Referrals made (≥ referred_to_partner)',
  placementsConfirmed: 'Placements confirmed',
  completedAssistance: 'Completed assistance',
  activeOpportunities: 'Active opportunities (open / limited / waitlist)',
  activePartners: 'Active published partners',
};

export default function AdminImpactPage() {
  return (
    <AdminLayout title="Impact metrics">
      <ImpactDashboard />
    </AdminLayout>
  );
}

interface I18nFields { label: string; context: string }
const EMPTY_I18N: I18nFields = { label: '', context: '' };

function ImpactDashboard() {
  const authed = useAuthed();
  const [computed, setComputed] = useState<ComputedImpactMetrics | null>(null);
  const [computedAt, setComputedAt] = useState<string>('');
  const [metrics, setMetrics] = useState<AdminManualMetric[]>([]);
  const [i18nRows, setI18nRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function reload() {
    try {
      const [c, m] = await Promise.all([getComputedImpact(authed), listManualMetrics(authed)]);
      setComputed(c.metrics);
      setComputedAt(c.computedAt);
      setMetrics(m.items || []);
      setI18nRows(m.i18n || []);
    } catch (err) {
      setError((err as { error?: string }).error || 'load_failed');
    }
  }

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try { await reload(); } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed]);

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn&apos;t load impact data ({error}).</p>;

  const i18nByPk = new Map<string, Partial<Record<Locale, I18nFields>>>();
  for (const r of i18nRows) {
    const pk = String(r.pk || '');
    const sk = String(r.sk || '');
    if (!sk.startsWith('I18N#')) continue;
    const loc = sk.slice('I18N#'.length) as Locale;
    if (loc !== 'en' && loc !== 'ru' && loc !== 'es') continue;
    const existing = i18nByPk.get(pk) || {};
    existing[loc] = { label: String(r.label || ''), context: String(r.context || '') };
    i18nByPk.set(pk, existing);
  }

  return (
    <div className="flex flex-col gap-6">
      {feedback && (
        <div className={`rounded-lg px-3 py-2 text-[13px] flex items-start gap-2 ${feedback.kind === 'ok' ? 'bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20' : 'bg-[#fdecec] text-red border border-red/30'}`}>
          {feedback.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-end justify-between flex-wrap gap-2">
          <h2 className="text-lg font-extrabold text-navy">Computed from records</h2>
          <span className="text-[12px] text-slate">As of {new Date(computedAt).toLocaleString()}</span>
        </div>
        <p className="text-[12px] text-slate">These numbers rebuild on every public deploy. They are the authoritative public-page values — you do not curate them here.</p>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {computed && (Object.keys(computed) as Array<keyof ComputedImpactMetrics>).map((k) => (
            <div key={k} className="bg-mist border border-line rounded-xl p-4">
              <div className="text-[28px] font-extrabold text-navy">{computed[k].toLocaleString()}</div>
              <div className="text-[12px] text-slate mt-1">{COMPUTED_LABELS[k]}</div>
            </div>
          ))}
        </dl>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-lg font-extrabold text-navy">Attested metrics</h2>
          {!creating && (
            <button type="button" onClick={() => setCreating(true)} className="btn-primary inline-flex items-center gap-2"><Plus className="w-4 h-4" />New metric</button>
          )}
        </div>
        <p className="text-[12px] text-slate">Operator-entered figures with an attestation trail. The <code>publicVisible</code> toggle controls whether each appears on the public /impact page.</p>

        {creating && <MetricEditor mode="create" onDone={() => { setCreating(false); setFeedback({ kind: 'ok', text: 'Metric created.' }); reload(); }} onCancel={() => setCreating(false)} />}

        {metrics.length === 0 && !creating && <p className="text-slate text-sm">No attested metrics yet.</p>}

        <ul className="flex flex-col gap-3">
          {metrics.map((m) => {
            const slug = m.slug || m.pk.slice('METRIC#'.length);
            const i18n = i18nByPk.get(m.pk) || {};
            if (editing === slug) {
              return (
                <li key={m.pk}>
                  <MetricEditor
                    mode="edit"
                    initialMeta={m}
                    initialI18n={{
                      en: i18n.en || { ...EMPTY_I18N },
                      ru: i18n.ru || { ...EMPTY_I18N },
                      es: i18n.es || { ...EMPTY_I18N },
                    }}
                    onDone={() => { setEditing(null); setFeedback({ kind: 'ok', text: 'Metric saved.' }); reload(); }}
                    onCancel={() => setEditing(null)}
                  />
                </li>
              );
            }
            return (
              <li key={m.pk} className="bg-white border border-line rounded-2xl p-5 flex items-start gap-4 flex-wrap">
                <div className="flex flex-col gap-1 min-w-0 flex-[2_1_280px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[26px] font-extrabold text-red leading-none">{m.value === null ? '—' : m.value}{m.unit ? ` ${m.unit}` : ''}</span>
                    {m.publicVisible ? (
                      <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20">public</span>
                    ) : (
                      <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-slate border border-line">draft</span>
                    )}
                  </div>
                  <div className="font-bold text-navy text-[15px]">{i18n.en?.label || slug}</div>
                  {m.source && <div className="text-[13px] text-slate">Source: {m.source}</div>}
                  {m.attestedBy && <div className="text-[12px] text-slate/80">Attested by {m.attestedBy} on {m.verifiedAt}</div>}
                </div>
                <div className="flex gap-2 shrink-0 flex-[1_1_auto]">
                  <button type="button" onClick={() => setEditing(slug)} className="btn-outline">Edit</button>
                  <button type="button" onClick={async () => { if (!confirm(`Delete metric "${slug}"?`)) return; try { await deleteManualMetric(authed, slug); setFeedback({ kind: 'ok', text: 'Metric deleted.' }); reload(); } catch (ex) { setFeedback({ kind: 'err', text: `Delete failed: ${(ex as { error?: string }).error || 'unknown'}` }); } }} className="btn-outline inline-flex items-center gap-1 border-red/30 text-red"><Trash2 className="w-4 h-4" /> Delete</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function MetricEditor({
  mode,
  initialMeta,
  initialI18n,
  onDone,
  onCancel,
}: {
  mode: 'create' | 'edit';
  initialMeta?: AdminManualMetric;
  initialI18n?: Record<Locale, I18nFields>;
  onDone: () => void;
  onCancel: () => void;
}) {
  const authed = useAuthed();
  const [slug, setSlug] = useState(initialMeta?.slug || '');
  const [valueStr, setValueStr] = useState(initialMeta?.value === null || initialMeta?.value === undefined ? '' : String(initialMeta.value));
  const [unit, setUnit] = useState(initialMeta?.unit || '');
  const [source, setSource] = useState(initialMeta?.source || '');
  const [reportingPeriodStart, setReportingPeriodStart] = useState(initialMeta?.reportingPeriodStart || '');
  const [reportingPeriodEnd, setReportingPeriodEnd] = useState(initialMeta?.reportingPeriodEnd || '');
  const [attestedBy, setAttestedBy] = useState(initialMeta?.attestedBy || '');
  const [verifiedAt, setVerifiedAt] = useState(initialMeta?.verifiedAt || new Date().toISOString().slice(0, 10));
  const [internalExplanation, setInternalExplanation] = useState(initialMeta?.internalExplanation || '');
  const [publicVisible, setPublicVisible] = useState(!!initialMeta?.publicVisible);
  const [displayOrder, setDisplayOrder] = useState(String(initialMeta?.displayOrder ?? 0));
  const [i18n, setI18n] = useState<Record<Locale, I18nFields>>(initialI18n || { en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N } });
  const [activeLoc, setActiveLoc] = useState<Locale>('en');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function parsedValue(): number | string | null {
    const s = valueStr.trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) && s.match(/^-?\d+(\.\d+)?$/) ? n : s;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const body = {
        value: parsedValue(),
        unit: unit.trim(),
        source: source.trim(),
        reportingPeriodStart: reportingPeriodStart.trim(),
        reportingPeriodEnd: reportingPeriodEnd.trim(),
        attestedBy: attestedBy.trim(),
        verifiedAt: verifiedAt.trim(),
        internalExplanation: internalExplanation.trim(),
        publicVisible,
        displayOrder: Number(displayOrder) || 0,
      };
      if (mode === 'create') {
        const cleaned = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
        if (!cleaned) { setErr('Slug is required.'); setSaving(false); return; }
        await createManualMetric(authed, { slug: cleaned, ...body, i18n });
      } else {
        await patchManualMetric(authed, initialMeta!.slug, { meta: body, i18n });
      }
      onDone();
    } catch (ex) {
      setErr((ex as { error?: string }).error || 'failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="bg-white border border-line rounded-2xl p-5 flex flex-col gap-3">
      <h3 className="text-sm uppercase tracking-wider font-bold text-slate/80">{mode === 'create' ? 'New metric' : `Edit ${initialMeta?.slug}`}</h3>
      {mode === 'create' && (
        <Field label="Slug (stable id)"><input type="text" value={slug} onChange={(e) => setSlug(e.target.value)} className="input-field font-mono" required pattern="[a-z0-9][a-z0-9-]*" /></Field>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Field label='Value (number or free-form like "500+")'><input type="text" value={valueStr} onChange={(e) => setValueStr(e.target.value)} className="input-field" required /></Field>
        <Field label="Unit (optional)"><input type="text" value={unit} onChange={(e) => setUnit(e.target.value)} className="input-field" placeholder="families, lessons" /></Field>
        <Field label="Source (required for attestation)"><input type="text" value={source} onChange={(e) => setSource(e.target.value)} className="input-field" required placeholder="Annual report 2026, p.14" /></Field>
        <Field label="Attested by"><input type="email" value={attestedBy} onChange={(e) => setAttestedBy(e.target.value)} className="input-field" placeholder="(defaults to you)" /></Field>
        <Field label="Reporting period — start"><input type="date" value={reportingPeriodStart} onChange={(e) => setReportingPeriodStart(e.target.value)} className="input-field" /></Field>
        <Field label="Reporting period — end"><input type="date" value={reportingPeriodEnd} onChange={(e) => setReportingPeriodEnd(e.target.value)} className="input-field" /></Field>
        <Field label="Verified at"><input type="date" value={verifiedAt} onChange={(e) => setVerifiedAt(e.target.value)} className="input-field" /></Field>
        <Field label="Display order (lower = earlier)"><input type="number" value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} className="input-field" /></Field>
      </div>
      <Field label="Internal explanation (admin-only — never public)"><textarea rows={2} value={internalExplanation} onChange={(e) => setInternalExplanation(e.target.value)} className="input-field" /></Field>
      <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={publicVisible} onChange={(e) => setPublicVisible(e.target.checked)} className="w-4 h-4 accent-red" /> Public (appears on /impact page)</label>

      <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-line">
        <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Localized label</div>
        <div className="flex gap-1 text-[12px] font-semibold border border-line rounded-full p-1">
          {LOCALES.map((l) => (
            <button key={l} type="button" onClick={() => setActiveLoc(l)} className={`px-3 py-1 rounded-full ${activeLoc === l ? 'bg-navy text-white' : 'text-navy'}`}>{l.toUpperCase()}</button>
          ))}
        </div>
      </div>
      <Field label={`Label (${activeLoc.toUpperCase()})`}><input type="text" value={i18n[activeLoc].label} onChange={(e) => setI18n({ ...i18n, [activeLoc]: { ...i18n[activeLoc], label: e.target.value } })} className="input-field" /></Field>
      <Field label={`Context sentence (${activeLoc.toUpperCase()}) — shown under the number on /impact`}><textarea rows={2} value={i18n[activeLoc].context} onChange={(e) => setI18n({ ...i18n, [activeLoc]: { ...i18n[activeLoc], context: e.target.value } })} className="input-field" /></Field>

      {err && <div className="rounded-lg px-3 py-2 text-[13px] bg-[#fdecec] text-red border border-red/30 flex items-start gap-2"><AlertCircle className="w-4 h-4 mt-0.5" /><span>{err}</span></div>}

      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2">{saving ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</> : 'Save'}</button>
        <button type="button" onClick={onCancel} className="btn-outline">Cancel</button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">{label}</span>
      {children}
    </label>
  );
}
