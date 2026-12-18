import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Loader2, CheckCircle2, AlertCircle, Plus, Trash2, ChevronRight } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import {
  listPartners,
  getPartner,
  createPartner,
  patchPartner,
  deletePartner,
  type AdminPartner,
} from '../../lib/admin/client';

const LOCALES = ['en', 'ru', 'es'] as const;
type Locale = (typeof LOCALES)[number];

export default function AdminPartnersPage() {
  const router = useRouter();
  const slug = typeof router.query.slug === 'string' ? router.query.slug : null;
  const isNew = router.query.new === '1';
  return (
    <AdminLayout title={isNew ? 'New partner' : slug ? `Partner — ${slug}` : 'Partners'}>
      {isNew ? <NewPartner /> : slug ? <PartnerEditor slug={slug} /> : <PartnerList />}
    </AdminLayout>
  );
}

// ────────────────────────── list ──────────────────────────────────

function PartnerList() {
  const authed = useAuthed();
  const router = useRouter();
  const [rows, setRows] = useState<AdminPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const deletedSlug = typeof router.query.deleted === 'string' ? router.query.deleted : null;

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await listPartners(authed);
        const items = (res.items || []).filter(
          (it) => typeof (it as AdminPartner).sk === 'string' && (it as AdminPartner).sk === 'META',
        ) as AdminPartner[];
        if (!cancelled) setRows(items);
      } catch (err) {
        if (!cancelled) setError((err as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [authed]);

  const partners = rows.filter((r) => (r.resourceType || 'partner') === 'partner');
  const resources = rows.filter((r) => r.resourceType === 'resource');

  return (
    <div className="flex flex-col gap-4">
      {deletedSlug && (
        <div className="rounded-lg px-3 py-2 text-[13px] flex items-start gap-2 bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Record <code>{deletedSlug}</code> deleted. Public directory updates on next deploy (~2 min).</span>
        </div>
      )}
      <div className="flex justify-end">
        <Link href={{ pathname: '/admin/partners', query: { new: '1' } }} className="btn-primary inline-flex items-center gap-2">
          <Plus className="w-4 h-4" aria-hidden="true" /> New partner or resource
        </Link>
      </div>
      {loading ? (
        <p className="text-slate">Loading…</p>
      ) : error ? (
        <p className="text-red">Couldn&apos;t load partners ({error}).</p>
      ) : rows.length === 0 ? (
        <p className="text-slate">No partners or resources yet. Click &quot;New partner or resource&quot; to create one.</p>
      ) : (
        <>
          <Section title="Partners" rows={partners} />
          <Section title="Community resources" rows={resources} />
        </>
      )}
    </div>
  );
}

function Section({ title, rows }: { title: string; rows: AdminPartner[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm uppercase tracking-wider font-bold text-slate/80">{title}</h2>
      <ul className="flex flex-col gap-3">
        {rows.map((p) => {
          const id = p.pk?.slice('PARTNER#'.length) || '';
          return (
            <li key={p.pk}>
              <Link
                href={{ pathname: '/admin/partners', query: { slug: id } }}
                className="bg-white border border-line rounded-2xl p-4 flex items-center justify-between gap-4 hover:border-navy transition-colors"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-navy truncate">{p.legalName || id}</span>
                    {p.published ? (
                      <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20">published</span>
                    ) : (
                      <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-slate border border-line">draft</span>
                    )}
                  </div>
                  <div className="text-[13px] text-slate truncate">
                    {(p.categories || []).join(', ') || '—'}
                  </div>
                  <div className="text-[12px] text-slate/80">{p.website || '—'}</div>
                </div>
                <ChevronRight className="w-5 h-5 text-slate shrink-0" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ────────────────────────── create ────────────────────────────────

function NewPartner() {
  const authed = useAuthed();
  const router = useRouter();
  const [id, setId] = useState('');
  const [legalName, setLegalName] = useState('');
  const [resourceType, setResourceType] = useState<'partner' | 'resource'>('partner');
  const [website, setWebsite] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const cleaned = id.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
      if (!cleaned || !/^[a-z0-9][a-z0-9-]*$/.test(cleaned)) {
        setErr('Id must be lowercase letters, digits, hyphens; must start with letter/digit.');
        return;
      }
      await createPartner(authed, {
        id: cleaned,
        legalName: legalName.trim(),
        resourceType,
        website: website.trim(),
      });
      router.push({ pathname: '/admin/partners', query: { slug: cleaned } });
    } catch (e) {
      const payload = e as { error?: string };
      setErr(
        payload.error === 'already_exists'
          ? 'A partner with that id already exists. Pick a different id or edit the existing one.'
          : payload.error === 'missing_legal_name'
            ? 'Legal name is required.'
            : `Create failed: ${payload.error || 'unknown'}`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onCreate} className="flex flex-col gap-4 max-w-[560px]">
      <div>
        <Link href="/admin/partners" className="text-[13px] text-slate underline">← All partners</Link>
      </div>
      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">New partner or community resource</h2>
        <p className="text-[12px] text-slate">
          Partners are formal collaborators (we coordinate referrals). Community resources are informational — we point families to them
          without a formal arrangement.
        </p>
        <Field label="Record type">
          <div className="flex gap-2">
            {(['partner', 'resource'] as const).map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={() => setResourceType(rt)}
                className={`px-4 py-2 rounded-full text-sm font-bold border ${resourceType === rt ? 'bg-navy text-white border-navy' : 'bg-white text-navy border-line hover:border-navy'}`}
              >
                {rt === 'partner' ? 'Partner' : 'Community resource'}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Id (stable slug — used in URLs + internal references)">
          <input
            type="text"
            value={id}
            onChange={(e) => setId(e.target.value)}
            className="input-field font-mono"
            placeholder="e.g. miami-dade-public-library"
            required
            pattern="[a-z0-9][a-z0-9-]*"
          />
        </Field>
        <Field label="Legal name (as the organization prefers to be referred to)">
          <input type="text" value={legalName} onChange={(e) => setLegalName(e.target.value)} className="input-field" required />
        </Field>
        <Field label="Website (optional)">
          <input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} className="input-field" placeholder="https://..." />
        </Field>
        {err && (
          <div className="rounded-lg px-3 py-2 text-[13px] bg-[#fdecec] text-red border border-red/30 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{err}</span>
          </div>
        )}
        <div>
          <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2">
            {saving ? (<><Loader2 className="w-4 h-4 animate-spin" />Creating…</>) : 'Create'}
          </button>
          <span className="text-[12px] text-slate ml-3">Starts in <code>draft</code>. Publish from the edit page.</span>
        </div>
      </section>
    </form>
  );
}

// ────────────────────────── edit ──────────────────────────────────

interface I18nFields {
  shortDescription: string;
}
const EMPTY_I18N: I18nFields = { shortDescription: '' };

function PartnerEditor({ slug }: { slug: string }) {
  const authed = useAuthed();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [legalName, setLegalName] = useState('');
  const [resourceType, setResourceType] = useState<'partner' | 'resource'>('partner');
  const [website, setWebsite] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [published, setPublished] = useState(false);
  const [displayOrder, setDisplayOrder] = useState<string>('0');
  const [categoriesText, setCategoriesText] = useState('');
  const [countiesText, setCountiesText] = useState('');
  const [languagesText, setLanguagesText] = useState('');
  const [primaryContactEmail, setPrimaryContactEmail] = useState('');
  const [primaryContactName, setPrimaryContactName] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [i18n, setI18n] = useState<Record<Locale, I18nFields>>({ en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N } });
  const [activeLoc, setActiveLoc] = useState<Locale>('en');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getPartner(authed, slug);
        if (cancelled) return;
        const items = res.items || [];
        const meta = items.find((it) => typeof it.sk === 'string' && it.sk === 'META') as AdminPartner | undefined;
        if (!meta) {
          setError('not_found');
          return;
        }
        setLegalName(meta.legalName || '');
        setResourceType((meta.resourceType as 'partner' | 'resource') || 'partner');
        setWebsite(meta.website || '');
        setLogoUrl(meta.logoUrl || '');
        setPublished(!!meta.published);
        setDisplayOrder(String(meta.displayOrder ?? 0));
        setCategoriesText((meta.categories || []).join(', '));
        setCountiesText((meta.counties || []).join(', '));
        setLanguagesText((meta.languages || []).join(', '));
        setPrimaryContactEmail(meta.primaryContactEmail || '');
        setPrimaryContactName(meta.primaryContactName || '');
        setInternalNotes(meta.internalNotes || '');
        const nextI18n: Record<Locale, I18nFields> = { en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N } };
        for (const it of items) {
          const sk = typeof it.sk === 'string' ? it.sk : '';
          if (sk.startsWith('I18N#')) {
            const loc = sk.slice('I18N#'.length) as Locale;
            if (loc === 'en' || loc === 'ru' || loc === 'es') {
              nextI18n[loc] = { shortDescription: String((it as { shortDescription?: string }).shortDescription || '') };
            }
          }
        }
        setI18n(nextI18n);
      } catch (err) {
        if (!cancelled) setError((err as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [authed, slug]);

  const parseList = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await patchPartner(authed, slug, {
        meta: {
          legalName: legalName.trim(),
          resourceType,
          website: website.trim(),
          logoUrl: logoUrl.trim(),
          published,
          displayOrder: Number(displayOrder) || 0,
          categories: parseList(categoriesText),
          counties: parseList(countiesText),
          languages: parseList(languagesText),
          primaryContactEmail: primaryContactEmail.trim(),
          primaryContactName: primaryContactName.trim(),
          internalNotes,
          partnershipStatus: resourceType,
        },
        i18n: {
          en: { shortDescription: i18n.en.shortDescription },
          ru: { shortDescription: i18n.ru.shortDescription },
          es: { shortDescription: i18n.es.shortDescription },
        },
      });
      setFeedback({ kind: 'ok', text: 'Saved. Public directory rebuild triggered — ~2 minutes to live.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: `Save failed: ${(err as { error?: string }).error || 'unknown'}` });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!confirm(`Delete "${legalName || slug}" permanently? This cannot be undone.`)) return;
    try {
      await deletePartner(authed, slug);
      router.push({ pathname: '/admin/partners', query: { deleted: slug } });
    } catch (err) {
      const payload = err as { error?: string; opportunityCount?: number };
      setFeedback({
        kind: 'err',
        text: payload.error === 'in_use'
          ? `Cannot delete: ${payload.opportunityCount ?? 1} opportunity record(s) reference this partner. Reassign them first.`
          : `Delete failed: ${payload.error || 'unknown'}`,
      });
    }
  }

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn&apos;t load partner ({error}).</p>;

  return (
    <form onSubmit={onSave} className="flex flex-col gap-6 max-w-[820px]">
      <div>
        <Link href="/admin/partners" className="text-[13px] text-slate underline">← All partners</Link>
      </div>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-navy">Visibility</h2>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} className="w-4 h-4 accent-red" />
            <span className="font-semibold">Published (visible on /partners)</span>
          </label>
        </div>
        <Field label="Record type">
          <div className="flex gap-2">
            {(['partner', 'resource'] as const).map((rt) => (
              <button key={rt} type="button" onClick={() => setResourceType(rt)}
                className={`px-3 py-1.5 rounded-full text-sm font-bold border ${resourceType === rt ? 'bg-navy text-white border-navy' : 'bg-white text-navy border-line hover:border-navy'}`}>
                {rt === 'partner' ? 'Partner' : 'Community resource'}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Display order (lower = earlier)">
          <input type="number" value={displayOrder} onChange={(e) => setDisplayOrder(e.target.value)} className="input-field max-w-[200px]" />
        </Field>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Public profile</h2>
        <Field label="Legal name">
          <input type="text" value={legalName} onChange={(e) => setLegalName(e.target.value)} className="input-field" required />
        </Field>
        <Field label="Website (https://…)">
          <input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} className="input-field" />
        </Field>
        <Field label="Logo URL (hosted image — https)">
          <input type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} className="input-field" placeholder="https://…/logo.png" />
        </Field>
        <Field label="Categories (comma-separated — e.g. swimming, wellness)">
          <input type="text" value={categoriesText} onChange={(e) => setCategoriesText(e.target.value)} className="input-field" />
        </Field>
        <Field label="Counties served (comma-separated — e.g. miami-dade, broward)">
          <input type="text" value={countiesText} onChange={(e) => setCountiesText(e.target.value)} className="input-field" />
        </Field>
        <Field label="Languages offered (ISO codes — e.g. en, ru, es)">
          <input type="text" value={languagesText} onChange={(e) => setLanguagesText(e.target.value)} className="input-field" />
        </Field>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-lg font-extrabold text-navy">Localized description</h2>
          <div className="flex gap-1 text-[12px] font-semibold border border-line rounded-full p-1">
            {LOCALES.map((l) => (
              <button key={l} type="button" onClick={() => setActiveLoc(l)}
                className={`px-3 py-1 rounded-full ${activeLoc === l ? 'bg-navy text-white' : 'text-navy'}`}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <Field label={`Short description (${activeLoc.toUpperCase()}) — 1–2 sentences, shown in the public directory`}>
          <textarea rows={3} maxLength={500} value={i18n[activeLoc].shortDescription}
            onChange={(e) => setI18n({ ...i18n, [activeLoc]: { shortDescription: e.target.value } })}
            className="input-field" />
        </Field>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Admin-only</h2>
        <p className="text-[12px] text-slate">Never shown publicly. Used for referral coordination.</p>
        <Field label="Primary contact name">
          <input type="text" value={primaryContactName} onChange={(e) => setPrimaryContactName(e.target.value)} className="input-field" />
        </Field>
        <Field label="Primary contact email">
          <input type="email" value={primaryContactEmail} onChange={(e) => setPrimaryContactEmail(e.target.value)} className="input-field" />
        </Field>
        <Field label="Internal notes">
          <textarea rows={3} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} className="input-field" />
        </Field>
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
        <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2">
          {saving ? (<><Loader2 className="w-4 h-4 animate-spin" />Saving…</>) : 'Save changes'}
        </button>
      </div>

      <section className="bg-white border border-red/30 rounded-2xl p-5 flex flex-col gap-2">
        <h3 className="text-sm font-extrabold text-red">Danger zone</h3>
        <p className="text-[12px] text-slate">
          Permanently delete this record. Blocked if any opportunity has <code>providerId = {slug}</code>.
          Reassign those opportunities first.
        </p>
        <div>
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-2 text-[13px] font-bold text-red hover:underline">
            <Trash2 className="w-4 h-4" /> Delete permanently
          </button>
        </div>
      </section>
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
