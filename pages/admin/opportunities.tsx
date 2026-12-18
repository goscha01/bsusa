import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ChevronRight, Loader2, AlertCircle, CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import {
  listOpportunities,
  listPartners,
  getOpportunity,
  patchOpportunity,
  setOpportunityStatus,
  rebuildOpportunity,
  createOpportunity,
  type AdminOpportunityMeta,
  type AdminPartner,
} from '../../lib/admin/client';

const STATUSES = ['draft', 'coming_soon', 'open', 'limited', 'waitlist', 'closed', 'expired', 'archived'];
const LOCALES = ['en', 'ru', 'es'] as const;
type Locale = (typeof LOCALES)[number];

interface I18nFields {
  title: string;
  summary: string;
  detailedDescription: string;
  eligibility: string;
  whatToExpect: string;
  costNote: string;
  capacityNote: string;
  windowNote: string;
  languageSupportNote: string;
  providerDisplayName: string;
  funderDisplayName: string;
  metaTitle: string;
  metaDescription: string;
  ogDescription: string;
}

const EMPTY_I18N: I18nFields = {
  title: '',
  summary: '',
  detailedDescription: '',
  eligibility: '',
  whatToExpect: '',
  costNote: '',
  capacityNote: '',
  windowNote: '',
  languageSupportNote: '',
  providerDisplayName: '',
  funderDisplayName: '',
  metaTitle: '',
  metaDescription: '',
  ogDescription: '',
};

export default function AdminOpportunitiesPage() {
  const router = useRouter();
  const slug = typeof router.query.slug === 'string' ? router.query.slug : null;
  const isNew = router.query.new === '1';

  return (
    <AdminLayout title={isNew ? 'New opportunity' : slug ? `Opportunity — ${slug}` : 'Opportunities'}>
      {isNew ? <NewOpportunity /> : slug ? <OpportunityEditor slug={slug} /> : <OpportunityList />}
    </AdminLayout>
  );
}

function OpportunityList() {
  const authed = useAuthed();
  const [items, setItems] = useState<AdminOpportunityMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await listOpportunities(authed);
        if (!cancelled) setItems(res.items || []);
      } catch (err) {
        if (!cancelled) setError((err as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [authed]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Link href={{ pathname: '/admin/opportunities', query: { new: '1' } }} className="btn-primary inline-flex items-center gap-2">
          <Plus className="w-4 h-4" aria-hidden="true" /> New opportunity
        </Link>
      </div>
      {loading ? (
        <p className="text-slate">Loading…</p>
      ) : error ? (
        <p className="text-red">Couldn&apos;t load opportunities ({error}).</p>
      ) : items.length === 0 ? (
        <p className="text-slate">No opportunities yet. Click &quot;New opportunity&quot; to create one.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((o) => {
            const slug = o.pk?.slice(4);
            return (
              <li key={o.pk}>
                <Link href={{ pathname: '/admin/opportunities', query: { slug } }}
                  className="bg-white border border-line rounded-2xl p-4 flex items-center justify-between gap-4 hover:border-navy transition-colors">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-navy">{slug}</span>
                      <StatusPill status={o.status} />
                    </div>
                    <div className="text-[13px] text-slate">
                      {o.providerId || '—'} • {o.serviceLocation || '—'}
                    </div>
                    <div className="text-[12px] text-slate/80">
                      Confirmed: {o.confirmedPlacements || 0}
                      {o.maxCapacity ? ` / ${o.maxCapacity} max` : ''}
                      {' • '}
                      Updated: {o.updatedAt?.slice(0, 10) || '—'}
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate shrink-0" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function NewOpportunity() {
  const authed = useAuthed();
  const router = useRouter();
  const [partners, setPartners] = useState<AdminPartner[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [slug, setSlug] = useState('');
  const [status, setStatus] = useState('draft');
  const [category, setCategory] = useState('other');
  const [providerId, setProviderId] = useState('');
  const [providerWebsite, setProviderWebsite] = useState('');
  const [serviceLocation, setServiceLocation] = useState('');
  const [countiesServed, setCountiesServed] = useState('');
  const [languagesAvailable, setLanguagesAvailable] = useState('en,ru,es');
  const [cost, setCost] = useState('free');
  const [capacityType, setCapacityType] = useState('estimated');
  const [capacityMin, setCapacityMin] = useState('');
  const [capacityMax, setCapacityMax] = useState('');
  const [maxCapacity, setMaxCapacity] = useState('');
  const [serviceStart, setServiceStart] = useState('');
  const [serviceEnd, setServiceEnd] = useState('');
  const [applicationDeadline, setApplicationDeadline] = useState('');
  const [internalNotes, setInternalNotes] = useState('');

  const [i18n, setI18n] = useState<Record<Locale, I18nFields>>({
    en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N },
  });
  const [activeLoc, setActiveLoc] = useState<Locale>('en');

  useEffect(() => {
    if (!authed.getIdToken()) return;
    listPartners(authed).then((r) => setPartners(r.items || [])).catch(() => undefined);
  }, [authed]);

  function updateI18n<K extends keyof I18nFields>(loc: Locale, key: K, value: I18nFields[K]) {
    setI18n((prev) => ({ ...prev, [loc]: { ...prev[loc], [key]: value } }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = slug.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(cleaned)) {
      setErr('Slug must be lowercase letters, digits, and hyphens.');
      return;
    }
    if (!i18n.en.title) {
      setErr('English title is required.');
      return;
    }
    setSubmitting(true);
    setErr(null);
    try {
      await createOpportunity(authed, {
        slug: cleaned,
        status, category, providerId, providerWebsite, serviceLocation,
        countiesServed: countiesServed.split(',').map((s) => s.trim()).filter(Boolean),
        languagesAvailable: languagesAvailable.split(',').map((s) => s.trim()).filter(Boolean),
        cost, capacityType,
        capacityMin: capacityMin === '' ? null : Number(capacityMin),
        capacityMax: capacityMax === '' ? null : Number(capacityMax),
        maxCapacity: maxCapacity === '' ? null : Number(maxCapacity),
        serviceStart: serviceStart || null,
        serviceEnd: serviceEnd || null,
        applicationDeadline: applicationDeadline || null,
        internalNotes,
      });
      await patchOpportunity(authed, cleaned, { i18n: i18n as unknown as Record<string, Record<string, unknown>> });
      router.push({ pathname: '/admin/opportunities', query: { slug: cleaned } });
    } catch (e2) {
      const code = (e2 as { error?: string }).error || 'failed';
      setErr(code === 'slug_exists' ? 'An opportunity with this slug already exists.' : code);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6 max-w-[820px]">
      <div>
        <Link href="/admin/opportunities" className="text-[13px] text-slate underline">← All opportunities</Link>
      </div>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Identifier</h2>
        <Field label="Slug (lowercase, hyphens; stable URL)">
          <input className="input-field" required maxLength={64} placeholder="e.g. after-school-tutoring" value={slug}
            onChange={(e) => setSlug(e.target.value)} />
        </Field>
        <Field label="Initial status">
          <select className="input-field" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Provider + location</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Partner (provider)">
            <select className="input-field" value={providerId} onChange={(e) => setProviderId(e.target.value)}>
              <option value="">(none)</option>
              {partners.map((p) => (
                <option key={p.pk} value={p.pk?.slice('PARTNER#'.length)}>{p.legalName}</option>
              ))}
            </select>
          </Field>
          <Field label="Provider website (full URL)">
            <input className="input-field" maxLength={300} value={providerWebsite} onChange={(e) => setProviderWebsite(e.target.value)} />
          </Field>
          <Field label="Service location">
            <input className="input-field" maxLength={300} value={serviceLocation} onChange={(e) => setServiceLocation(e.target.value)} />
          </Field>
          <Field label="Category">
            <select className="input-field" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="swimming">swimming</option>
              <option value="education">education</option>
              <option value="legal">legal</option>
              <option value="housing">housing</option>
              <option value="employment">employment</option>
              <option value="wellness">wellness</option>
              <option value="other">other</option>
            </select>
          </Field>
          <Field label="Counties served (comma-separated slugs; empty = any)">
            <input className="input-field" value={countiesServed} onChange={(e) => setCountiesServed(e.target.value)} placeholder="e.g. miami-dade, broward" />
          </Field>
          <Field label="Languages available (comma-separated ISO 2)">
            <input className="input-field" value={languagesAvailable} onChange={(e) => setLanguagesAvailable(e.target.value)} />
          </Field>
        </div>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Capacity + dates</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Cost model">
            <select className="input-field" value={cost} onChange={(e) => setCost(e.target.value)}>
              <option value="free">free</option>
              <option value="free_during_grant">free_during_grant</option>
              <option value="sliding_scale">sliding_scale</option>
              <option value="fee_based">fee_based</option>
            </select>
          </Field>
          <Field label="Capacity type">
            <select className="input-field" value={capacityType} onChange={(e) => setCapacityType(e.target.value)}>
              <option value="fixed">fixed</option>
              <option value="estimated">estimated</option>
              <option value="unlimited">unlimited</option>
              <option value="unknown">unknown</option>
            </select>
          </Field>
          <Field label="Max capacity (authoritative)">
            <input type="number" min={0} className="input-field" value={maxCapacity} onChange={(e) => setMaxCapacity(e.target.value)} />
          </Field>
          <Field label="Estimate — min">
            <input type="number" min={0} className="input-field" value={capacityMin} onChange={(e) => setCapacityMin(e.target.value)} />
          </Field>
          <Field label="Estimate — max">
            <input type="number" min={0} className="input-field" value={capacityMax} onChange={(e) => setCapacityMax(e.target.value)} />
          </Field>
          <Field label="Application deadline (optional)">
            <input type="date" className="input-field" value={applicationDeadline} onChange={(e) => setApplicationDeadline(e.target.value)} />
          </Field>
          <Field label="Service start">
            <input type="date" className="input-field" value={serviceStart} onChange={(e) => setServiceStart(e.target.value)} />
          </Field>
          <Field label="Service end">
            <input type="date" className="input-field" value={serviceEnd} onChange={(e) => setServiceEnd(e.target.value)} />
          </Field>
        </div>
        <Field label="Internal notes (admin only)">
          <textarea rows={3} className="input-field" value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} />
        </Field>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Localized content</h2>
        <div className="flex gap-2">
          {LOCALES.map((loc) => (
            <button key={loc} type="button" onClick={() => setActiveLoc(loc)}
              className={`text-[13px] font-bold px-3 py-1.5 rounded ${activeLoc === loc ? 'bg-navy text-white' : 'text-navy hover:bg-mist'}`}>
              {loc.toUpperCase()}
            </button>
          ))}
        </div>
        <I18nFieldsEditor
          value={i18n[activeLoc]}
          onChange={(k, v) => updateI18n(activeLoc, k, v)}
        />
      </section>

      {err && (
        <div className="rounded-lg bg-[#fdecec] border border-red/30 px-3 py-2 text-[13px] text-red flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={submitting} className="btn-primary disabled:opacity-60">
          {submitting ? (<><Loader2 className="w-4 h-4 animate-spin" />Creating…</>) : 'Create opportunity'}
        </button>
        <span className="text-[13px] text-slate">The opportunity will be created in <code>{status}</code> status. Trigger a rebuild from the edit page when ready.</span>
      </div>
    </form>
  );
}

function I18nFieldsEditor({ value, onChange }: { value: I18nFields; onChange: <K extends keyof I18nFields>(k: K, v: I18nFields[K]) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Field label="Title (required for English)">
        <input className="input-field" maxLength={300} value={value.title} onChange={(e) => onChange('title', e.target.value)} />
      </Field>
      <Field label="Provider display name">
        <input className="input-field" maxLength={200} value={value.providerDisplayName} onChange={(e) => onChange('providerDisplayName', e.target.value)} />
      </Field>
      <Field label="Funder display name (optional)">
        <input className="input-field" maxLength={200} value={value.funderDisplayName} onChange={(e) => onChange('funderDisplayName', e.target.value)} />
      </Field>
      <Field label="Summary (1–2 sentences — shown on index card + hero)">
        <textarea rows={3} className="input-field" maxLength={800} value={value.summary} onChange={(e) => onChange('summary', e.target.value)} />
      </Field>
      <Field label="Detailed description (shown in main body)">
        <textarea rows={6} className="input-field" maxLength={5000} value={value.detailedDescription} onChange={(e) => onChange('detailedDescription', e.target.value)} />
      </Field>
      <Field label="Eligibility (who this is for)">
        <textarea rows={4} className="input-field" maxLength={2000} value={value.eligibility} onChange={(e) => onChange('eligibility', e.target.value)} />
      </Field>
      <Field label="What to expect">
        <textarea rows={3} className="input-field" maxLength={2000} value={value.whatToExpect} onChange={(e) => onChange('whatToExpect', e.target.value)} />
      </Field>
      <Field label="Cost note">
        <textarea rows={2} className="input-field" maxLength={1000} value={value.costNote} onChange={(e) => onChange('costNote', e.target.value)} />
      </Field>
      <Field label="Capacity note">
        <textarea rows={2} className="input-field" maxLength={500} value={value.capacityNote} onChange={(e) => onChange('capacityNote', e.target.value)} />
      </Field>
      <Field label="Service window note">
        <textarea rows={2} className="input-field" maxLength={500} value={value.windowNote} onChange={(e) => onChange('windowNote', e.target.value)} />
      </Field>
      <Field label="Language support note">
        <textarea rows={2} className="input-field" maxLength={500} value={value.languageSupportNote} onChange={(e) => onChange('languageSupportNote', e.target.value)} />
      </Field>
      <details className="bg-mist rounded-lg p-3">
        <summary className="text-[13px] font-semibold cursor-pointer text-navy">SEO / social meta (optional)</summary>
        <div className="flex flex-col gap-3 mt-3">
          <Field label="Meta title (defaults to Title)">
            <input className="input-field" maxLength={160} value={value.metaTitle} onChange={(e) => onChange('metaTitle', e.target.value)} />
          </Field>
          <Field label="Meta description (defaults to Summary)">
            <textarea rows={2} className="input-field" maxLength={320} value={value.metaDescription} onChange={(e) => onChange('metaDescription', e.target.value)} />
          </Field>
          <Field label="OG description">
            <textarea rows={2} className="input-field" maxLength={320} value={value.ogDescription} onChange={(e) => onChange('ogDescription', e.target.value)} />
          </Field>
        </div>
      </details>
    </div>
  );
}

function OpportunityEditor({ slug }: { slug: string }) {
  const authed = useAuthed();
  const [records, setRecords] = useState<Array<{ pk: string; sk: string; [k: string]: unknown }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<null | { kind: 'ok' | 'err'; text: string }>(null);
  const [rebuilding, setRebuilding] = useState(false);

  const [status, setStatus] = useState('');
  const [maxCapacity, setMaxCapacity] = useState('');
  const [capacityMin, setCapacityMin] = useState('');
  const [capacityMax, setCapacityMax] = useState('');
  const [serviceStart, setServiceStart] = useState('');
  const [serviceEnd, setServiceEnd] = useState('');
  const [applicationDeadline, setApplicationDeadline] = useState('');
  const [internalNotes, setInternalNotes] = useState('');

  const [i18n, setI18n] = useState<Record<Locale, I18nFields>>({
    en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N },
  });
  const [activeLoc, setActiveLoc] = useState<Locale>('en');

  async function reload() {
    const res = await getOpportunity(authed, slug);
    setRecords(res.items as Array<{ pk: string; sk: string; [k: string]: unknown }>);
    const meta = res.items.find((i) => i.sk === 'META') as AdminOpportunityMeta | undefined;
    if (meta) {
      setStatus(String(meta.status || ''));
      setMaxCapacity(meta.maxCapacity != null ? String(meta.maxCapacity) : '');
      setCapacityMin(meta.capacityMin != null ? String(meta.capacityMin) : '');
      setCapacityMax(meta.capacityMax != null ? String(meta.capacityMax) : '');
      setServiceStart(String(meta.serviceStart || ''));
      setServiceEnd(String(meta.serviceEnd || ''));
      setApplicationDeadline(String(meta.applicationDeadline || ''));
      setInternalNotes(String(meta.internalNotes || ''));
    }
    const fresh: Record<Locale, I18nFields> = { en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N } };
    for (const r of res.items as Array<Record<string, unknown>>) {
      const sk = String(r.sk || '');
      const match = sk.match(/^I18N#(en|ru|es)$/);
      if (!match) continue;
      const loc = match[1] as Locale;
      for (const k of Object.keys(EMPTY_I18N) as (keyof I18nFields)[]) {
        if (typeof r[k] === 'string') fresh[loc][k] = r[k] as string;
      }
    }
    setI18n(fresh);
  }

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        await reload();
      } catch (err) {
        if (!cancelled) setError((err as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, slug]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await patchOpportunity(authed, slug, {
        meta: {
          status,
          maxCapacity: maxCapacity === '' ? null : Number(maxCapacity),
          capacityMin: capacityMin === '' ? null : Number(capacityMin),
          capacityMax: capacityMax === '' ? null : Number(capacityMax),
          serviceStart: serviceStart || null,
          serviceEnd: serviceEnd || null,
          applicationDeadline: applicationDeadline || null,
          internalNotes,
        } as Partial<AdminOpportunityMeta>,
        i18n: i18n as unknown as Record<string, Record<string, unknown>>,
      });
      setFeedback({ kind: 'ok', text: 'Saved. Click "Rebuild site" to publish changes to the static site.' });
    } catch {
      setFeedback({ kind: 'err', text: 'Save failed — try again.' });
    } finally {
      setSaving(false);
    }
  }

  async function onStatusAction(verb: 'publish' | 'unpublish' | 'archive', newStatus?: string) {
    setSaving(true);
    setFeedback(null);
    try {
      await setOpportunityStatus(authed, slug, verb, newStatus);
      setStatus(verb === 'archive' ? 'archived' : verb === 'unpublish' ? 'draft' : newStatus || 'open');
      setFeedback({ kind: 'ok', text: 'Status set. Click "Rebuild site" to update the public pages.' });
    } catch {
      setFeedback({ kind: 'err', text: 'Status change failed.' });
    } finally {
      setSaving(false);
    }
  }

  async function onRebuild() {
    setRebuilding(true);
    setFeedback(null);
    try {
      await rebuildOpportunity(authed, slug);
      setFeedback({ kind: 'ok', text: 'Rebuild triggered. GitHub Actions will rebuild + redeploy in ~2 minutes.' });
    } catch (e) {
      const code = (e as { error?: string }).error || '';
      setFeedback({
        kind: 'err',
        text: code === 'gh_dispatch_not_configured'
          ? 'GitHub dispatch token not configured. Operator must populate /bsusa/admin/gh_dispatch_token in SSM.'
          : `Rebuild failed (${code || 'unknown'}).`,
      });
    } finally {
      setRebuilding(false);
    }
  }

  function updateI18n<K extends keyof I18nFields>(loc: Locale, key: K, value: I18nFields[K]) {
    setI18n((prev) => ({ ...prev, [loc]: { ...prev[loc], [key]: value } }));
  }

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn&apos;t load opportunity ({error}).</p>;
  if (records.length === 0) return <p className="text-slate">Not found.</p>;

  const meta = records.find((r) => r.sk === 'META') as AdminOpportunityMeta | undefined;

  return (
    <form onSubmit={onSave} className="flex flex-col gap-6 max-w-[820px]">
      <div>
        <Link href="/admin/opportunities" className="text-[13px] text-slate underline">← All opportunities</Link>
      </div>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-navy">Status + publication</h2>
          <button type="button" onClick={onRebuild} disabled={rebuilding}
            className="btn-navy inline-flex items-center gap-2 disabled:opacity-60">
            {rebuilding ? <><Loader2 className="w-4 h-4 animate-spin" /> Triggering…</> : <><RefreshCw className="w-4 h-4" /> Rebuild site</>}
          </button>
        </div>
        <div className="flex items-center gap-3">
          <StatusPill status={status} />
          <span className="text-[13px] text-slate">
            Confirmed placements: {meta?.confirmedPlacements ?? 0}
            {meta?.maxCapacity ? ` / ${meta.maxCapacity}` : ''}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onStatusAction('publish', 'open')} disabled={saving} className="btn-primary disabled:opacity-60">
            Publish as Open
          </button>
          <button type="button" onClick={() => onStatusAction('publish', 'limited')} disabled={saving} className="btn-outline disabled:opacity-60">
            Publish as Limited
          </button>
          <button type="button" onClick={() => onStatusAction('publish', 'waitlist')} disabled={saving} className="btn-outline disabled:opacity-60">
            Publish as Waitlist
          </button>
          <button type="button" onClick={() => onStatusAction('unpublish')} disabled={saving} className="btn-outline disabled:opacity-60">
            Unpublish (Draft)
          </button>
          <button type="button" onClick={() => onStatusAction('archive')} disabled={saving} className="btn-outline disabled:opacity-60">
            Archive
          </button>
        </div>
        <p className="text-[12px] text-slate/80">
          Status changes propagate to the public API immediately. Static
          HTML pages update on the next rebuild. Unpublish / archive
          removes the opportunity&apos;s HTML from S3 on the next rebuild
          via <code>aws s3 sync --delete</code>.
        </p>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Operational fields</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Status">
            <select className="input-field" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Max capacity (authoritative)">
            <input type="number" min={0} className="input-field" value={maxCapacity} onChange={(e) => setMaxCapacity(e.target.value)} />
          </Field>
          <Field label="Estimate — min">
            <input type="number" min={0} className="input-field" value={capacityMin} onChange={(e) => setCapacityMin(e.target.value)} />
          </Field>
          <Field label="Estimate — max">
            <input type="number" min={0} className="input-field" value={capacityMax} onChange={(e) => setCapacityMax(e.target.value)} />
          </Field>
          <Field label="Service start">
            <input type="date" className="input-field" value={serviceStart} onChange={(e) => setServiceStart(e.target.value)} />
          </Field>
          <Field label="Service end">
            <input type="date" className="input-field" value={serviceEnd} onChange={(e) => setServiceEnd(e.target.value)} />
          </Field>
          <Field label="Application deadline (optional)">
            <input type="date" className="input-field" value={applicationDeadline} onChange={(e) => setApplicationDeadline(e.target.value)} />
          </Field>
        </div>
        <Field label="Internal notes (admin only)">
          <textarea rows={3} className="input-field" value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} />
        </Field>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Localized content</h2>
        <div className="flex gap-2">
          {LOCALES.map((loc) => (
            <button key={loc} type="button" onClick={() => setActiveLoc(loc)}
              className={`text-[13px] font-bold px-3 py-1.5 rounded ${activeLoc === loc ? 'bg-navy text-white' : 'text-navy hover:bg-mist'}`}>
              {loc.toUpperCase()}
            </button>
          ))}
        </div>
        <I18nFieldsEditor
          value={i18n[activeLoc]}
          onChange={(k, v) => updateI18n(activeLoc, k, v)}
        />
      </section>

      {feedback && (
        <div className={`rounded-lg px-3 py-2 text-[13px] flex items-start gap-2 ${
          feedback.kind === 'ok' ? 'bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20' : 'bg-[#fdecec] text-red border border-red/30'
        }`}>
          {feedback.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60">
          {saving ? (<><Loader2 className="w-4 h-4 animate-spin" />Saving…</>) : 'Save changes'}
        </button>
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

function StatusPill({ status }: { status: string }) {
  const tone =
    status === 'open'
      ? 'bg-[#E6F4EA] text-[#1F6F3F] border-[#1F6F3F]/20'
      : status === 'limited' || status === 'waitlist' || status === 'coming_soon'
        ? 'bg-accent-tint text-navy border-accent/40'
        : status === 'closed' || status === 'expired' || status === 'archived'
          ? 'bg-mist text-slate border-line'
          : 'bg-mist text-navy border-line';
  return (
    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${tone}`}>
      {status || 'unknown'}
    </span>
  );
}
