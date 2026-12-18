import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ChevronRight, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import {
  listOpportunities,
  getOpportunity,
  patchOpportunity,
  setOpportunityStatus,
  type AdminOpportunityMeta,
} from '../../lib/admin/client';

const STATUSES = ['draft', 'coming_soon', 'open', 'limited', 'waitlist', 'closed', 'expired', 'archived'];

export default function AdminOpportunitiesPage() {
  const router = useRouter();
  const slug = typeof router.query.slug === 'string' ? router.query.slug : null;

  return (
    <AdminLayout title={slug ? `Opportunity — ${slug}` : 'Opportunities'}>
      {slug ? <OpportunityEditor slug={slug} /> : <OpportunityList />}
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
    return () => {
      cancelled = true;
    };
  }, [authed]);

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn't load opportunities ({error}).</p>;

  return (
    <div className="flex flex-col gap-3">
      {items.length === 0 ? (
        <p className="text-slate">No opportunities yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((o) => {
            const slug = o.pk?.slice(4);
            return (
              <li key={o.pk}>
                <Link
                  href={{ pathname: '/admin/opportunities', query: { slug } }}
                  className="bg-white border border-line rounded-2xl p-4 flex items-center justify-between gap-4 hover:border-navy transition-colors"
                >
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

function OpportunityEditor({ slug }: { slug: string }) {
  const authed = useAuthed();
  const router = useRouter();
  const [records, setRecords] = useState<Array<{ pk: string; sk: string; [k: string]: unknown }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<null | 'ok' | 'err'>(null);
  const [status, setStatus] = useState('');
  const [maxCapacity, setMaxCapacity] = useState<string>('');
  const [capacityMin, setCapacityMin] = useState<string>('');
  const [capacityMax, setCapacityMax] = useState<string>('');
  const [serviceStart, setServiceStart] = useState('');
  const [serviceEnd, setServiceEnd] = useState('');
  const [applicationDeadline, setApplicationDeadline] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [titleRu, setTitleRu] = useState('');
  const [titleEs, setTitleEs] = useState('');

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getOpportunity(authed, slug);
        if (cancelled) return;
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
        for (const r of res.items as Array<Record<string, unknown>>) {
          if (r.sk === 'I18N#en') setTitleEn(String(r.title || ''));
          if (r.sk === 'I18N#ru') setTitleRu(String(r.title || ''));
          if (r.sk === 'I18N#es') setTitleEs(String(r.title || ''));
        }
      } catch (err) {
        if (!cancelled) setError((err as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authed, slug]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaved(null);
    try {
      const body: Parameters<typeof patchOpportunity>[2] = {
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
        i18n: {
          en: { title: titleEn },
          ru: { title: titleRu },
          es: { title: titleEs },
        },
      };
      await patchOpportunity(authed, slug, body);
      setSaved('ok');
    } catch {
      setSaved('err');
    } finally {
      setSaving(false);
    }
  }

  async function onStatusAction(verb: 'publish' | 'unpublish' | 'archive', newStatus?: string) {
    setSaving(true);
    setSaved(null);
    try {
      await setOpportunityStatus(authed, slug, verb, newStatus);
      setStatus(verb === 'archive' ? 'archived' : verb === 'unpublish' ? 'draft' : newStatus || 'open');
      setSaved('ok');
    } catch {
      setSaved('err');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn't load opportunity ({error}).</p>;
  if (records.length === 0) return <p className="text-slate">Not found.</p>;

  const meta = records.find((r) => r.sk === 'META') as AdminOpportunityMeta | undefined;

  return (
    <form onSubmit={onSave} className="flex flex-col gap-6">
      <div>
        <Link href="/admin/opportunities" className="text-[13px] text-slate underline">
          ← All opportunities
        </Link>
      </div>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Status + publication</h2>
        <div className="flex items-center gap-3">
          <StatusPill status={status} />
          <span className="text-[13px] text-slate">
            Confirmed placements: {meta?.confirmedPlacements ?? 0}
            {meta?.maxCapacity ? ` / ${meta.maxCapacity}` : ''}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onStatusAction('publish', 'open')} disabled={saving} className="btn-navy disabled:opacity-60">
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
          Status changes propagate to the public API immediately. The static
          HTML pages continue to render baked content until the next
          deployment, but the detail page client-side-fetches live status
          and swaps the application form accordingly.
        </p>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Operational fields</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Status">
            <select className="input-field" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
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
        <h2 className="text-lg font-extrabold text-navy">Localized title</h2>
        <p className="text-[13px] text-slate">
          Light-touch edit for Phase 1 — full localized content editor
          ships in Phase 2. For now you can update the title in each
          locale; the full page body still comes from the baked JSON.
        </p>
        <Field label="English">
          <input className="input-field" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
        </Field>
        <Field label="Russian">
          <input className="input-field" value={titleRu} onChange={(e) => setTitleRu(e.target.value)} />
        </Field>
        <Field label="Spanish">
          <input className="input-field" value={titleEs} onChange={(e) => setTitleEs(e.target.value)} />
        </Field>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60">
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Saving…
            </>
          ) : (
            'Save changes'
          )}
        </button>
        {saved === 'ok' && (
          <span className="inline-flex items-center gap-2 text-[14px] text-navy">
            <CheckCircle2 className="w-4 h-4 text-red" aria-hidden="true" /> Saved
          </span>
        )}
        {saved === 'err' && (
          <span className="inline-flex items-center gap-2 text-[14px] text-red">
            <AlertCircle className="w-4 h-4" aria-hidden="true" /> Save failed — try again
          </span>
        )}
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
