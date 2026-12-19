import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Loader2, AlertCircle, CheckCircle2, Plus, Trash2, ChevronRight, Mail, Send, Copy, Star, StarOff, Eye, EyeOff, Ban } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import {
  createStoryInvitation,
  listStoryInvitations,
  revokeStoryInvitation,
  listStories,
  getStory,
  patchStory,
  storyAction,
  deleteStory,
  uploadStoryPhoto,
  deleteStoryPhoto,
  type AdminStory,
  type AdminStoryInvitation,
} from '../../lib/admin/client';

const LOCALES = ['en', 'ru', 'es'] as const;
type Locale = (typeof LOCALES)[number];

export default function AdminStoriesPage() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  return (
    <AdminLayout title={id ? `Story — ${id.slice(0, 8)}` : 'Stories & feedback'}>
      {id ? <StoryEditor id={id} /> : <StoriesDashboard />}
    </AdminLayout>
  );
}

// ──────────────────────── dashboard ──────────────────────────────────

function StoriesDashboard() {
  const authed = useAuthed();
  const [stories, setStories] = useState<AdminStory[]>([]);
  const [invitations, setInvitations] = useState<AdminStoryInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'stories' | 'invitations'>('stories');

  async function reload() {
    try {
      const [s, i] = await Promise.all([listStories(authed), listStoryInvitations(authed)]);
      setStories(s.items || []);
      setInvitations(i.items || []);
    } catch (err) {
      setError((err as { error?: string }).error || 'load_failed');
    }
  }

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        await reload();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed]);

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn&apos;t load ({error}).</p>;

  const pendingStories = stories.filter((s) => s.publicationStatus === 'draft');
  const publishedStories = stories.filter((s) => s.publicationStatus === 'published');
  const revokedStories = stories.filter((s) => s.publicationStatus === 'revoked' || s.publicationStatus === 'anonymized');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 text-sm font-semibold border border-line rounded-full p-1 self-start">
        <button type="button" onClick={() => setTab('stories')} className={`px-4 py-1.5 rounded-full ${tab === 'stories' ? 'bg-navy text-white' : 'text-navy'}`}>
          Stories ({stories.length})
        </button>
        <button type="button" onClick={() => setTab('invitations')} className={`px-4 py-1.5 rounded-full ${tab === 'invitations' ? 'bg-navy text-white' : 'text-navy'}`}>
          Invitations ({invitations.length})
        </button>
      </div>

      {tab === 'stories' ? (
        <>
          <StoryGroup title="Awaiting review" rows={pendingStories} />
          <StoryGroup title="Published" rows={publishedStories} />
          <StoryGroup title="Revoked / anonymized" rows={revokedStories} />
          {stories.length === 0 && <p className="text-slate">No feedback submissions yet. Send an invitation from the Invitations tab to collect the first one.</p>}
        </>
      ) : (
        <InvitationsPanel invitations={invitations} onChange={reload} />
      )}
    </div>
  );
}

function StoryGroup({ title, rows }: { title: string; rows: AdminStory[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm uppercase tracking-wider font-bold text-slate/80">{title}</h3>
      <ul className="flex flex-col gap-2">
        {rows.map((s) => {
          const id = s.pk.slice('STORY#'.length);
          const name = s.pseudonym || s.beneficiaryFirstName || '(no name)';
          return (
            <li key={s.pk}>
              <Link href={{ pathname: '/admin/stories', query: { id } }}
                className="bg-white border border-line rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-navy transition-colors">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-navy truncate">{name}</span>
                    <StatusPill status={s.publicationStatus} />
                    {s.featured === 'yes' && <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40 inline-flex items-center gap-1"><Star className="w-3 h-3" /> featured</span>}
                    {s.isMinor && <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-navy border border-line">minor</span>}
                  </div>
                  <div className="text-[13px] text-slate truncate">
                    {s.opportunitySlug ? `Opportunity: ${s.opportunitySlug} · ` : ''}
                    Submitted {s.submittedAt?.slice(0, 10) || '—'}
                  </div>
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

function StatusPill({ status }: { status: string }) {
  const tone =
    status === 'published' ? 'bg-[#E6F4EA] text-[#1F6F3F] border-[#1F6F3F]/20'
    : status === 'revoked' ? 'bg-[#fdecec] text-red border-red/30'
    : status === 'anonymized' ? 'bg-mist text-slate border-line'
    : 'bg-accent-tint text-navy border-accent/40';
  return <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${tone}`}>{status}</span>;
}

// ──────────────────────── invitations panel ──────────────────────────

function InvitationsPanel({ invitations, onChange }: { invitations: AdminStoryInvitation[]; onChange: () => void }) {
  const authed = useAuthed();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [opp, setOpp] = useState('');
  const [locale, setLocale] = useState<Locale>('en');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<null | { token: string; emailSent: boolean; emailError?: string; expiresAt: string }>(null);
  const [err, setErr] = useState<string | null>(null);

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setErr(null);
    setResult(null);
    try {
      const res = await createStoryInvitation(authed, {
        beneficiaryEmail: email.trim(),
        beneficiaryName: name.trim(),
        opportunitySlug: opp.trim() || undefined,
        locale,
      });
      setResult(res);
      setEmail('');
      setName('');
      setOpp('');
      await onChange();
    } catch (ex) {
      setErr((ex as { error?: string }).error || 'failed');
    } finally {
      setSending(false);
    }
  }

  function makeUrl(token: string, loc?: string) {
    const prefix = loc && loc !== 'en' ? `/${loc}` : '';
    return `https://www.betterstartusa.org${prefix}/stories/submit/?t=${token}`;
  }

  async function revoke(token: string) {
    if (!confirm('Revoke this invitation? The beneficiary can no longer use it.')) return;
    try {
      await revokeStoryInvitation(authed, token);
      await onChange();
    } catch (ex) {
      alert(`Revoke failed: ${(ex as { error?: string }).error || 'unknown'}`);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={onSend} className="bg-white border border-line rounded-2xl p-5 flex flex-col gap-3">
        <h3 className="text-sm uppercase tracking-wider font-bold text-slate/80">Send a feedback invitation</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Beneficiary email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="input-field" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Beneficiary name (for the email salutation)</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Opportunity slug (optional)</span>
            <input type="text" value={opp} onChange={(e) => setOpp(e.target.value)} className="input-field font-mono" placeholder="e.g. adaptive-swimming" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Email language</span>
            <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} className="input-field">
              {LOCALES.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
            </select>
          </label>
        </div>
        {err && <div className="rounded-lg px-3 py-2 text-[13px] bg-[#fdecec] text-red border border-red/30 flex items-start gap-2"><AlertCircle className="w-4 h-4 mt-0.5" /><span>{err}</span></div>}
        {result && (
          <div className={`rounded-lg px-3 py-3 text-[13px] flex flex-col gap-2 ${result.emailSent ? 'bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20' : 'bg-accent-tint text-navy border border-accent/40'}`}>
            {result.emailSent ? (
              <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Invitation sent. Expires {result.expiresAt.slice(0, 10)}.</span>
            ) : (
              <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4" /> Stored, but email send failed ({result.emailError}). Share this link manually:</span>
            )}
            <div className="flex items-center gap-2">
              <input readOnly value={makeUrl(result.token, locale)} className="input-field font-mono text-[12px]" onClick={(e) => (e.target as HTMLInputElement).select()} />
              <button type="button" onClick={() => navigator.clipboard.writeText(makeUrl(result.token, locale))} className="btn-outline inline-flex items-center gap-1 shrink-0"><Copy className="w-3.5 h-3.5" /> Copy</button>
            </div>
          </div>
        )}
        <div>
          <button type="submit" disabled={sending} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2">
            {sending ? <><Loader2 className="w-4 h-4 animate-spin" />Sending…</> : <><Send className="w-4 h-4" />Send invitation</>}
          </button>
        </div>
      </form>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm uppercase tracking-wider font-bold text-slate/80">Recent invitations</h3>
        {invitations.length === 0 ? (
          <p className="text-slate text-sm">No invitations issued yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {invitations
              .sort((a, b) => (b.sentAt || '').localeCompare(a.sentAt || ''))
              .slice(0, 30)
              .map((inv) => {
                const token = inv.pk.slice('INVITE#'.length);
                const expired = inv.expiresAt && Date.parse(inv.expiresAt) < Date.now();
                const state = inv.revokedAt ? 'revoked' : inv.usedAt ? 'used' : expired ? 'expired' : 'open';
                return (
                  <li key={inv.pk} className="bg-white border border-line rounded-xl p-3 flex items-center justify-between gap-3">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Mail className="w-4 h-4 text-slate" />
                        <span className="font-semibold text-navy text-sm">{inv.beneficiaryEmail}</span>
                        <StatusPill status={state} />
                        {inv.opportunitySlug && <span className="text-[11px] text-slate">{inv.opportunitySlug}</span>}
                      </div>
                      <div className="text-[12px] text-slate/80">
                        Sent {inv.sentAt?.slice(0, 16).replace('T', ' ')} by {inv.sentBy}
                        {inv.expiresAt && ` · expires ${inv.expiresAt.slice(0, 10)}`}
                      </div>
                      {state === 'open' && (
                        <div className="flex items-center gap-2 mt-1">
                          <button type="button" onClick={() => navigator.clipboard.writeText(makeUrl(token, inv.locale))}
                            className="text-[12px] text-navy underline inline-flex items-center gap-1 hover:text-red">
                            <Copy className="w-3 h-3" /> Copy link
                          </button>
                          <button type="button" onClick={() => revoke(token)} className="text-[12px] text-red underline">Revoke</button>
                        </div>
                      )}
                      {inv.storyId && <Link href={{ pathname: '/admin/stories', query: { id: inv.storyId } }} className="text-[12px] text-navy underline mt-0.5 self-start">View story →</Link>}
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </section>
    </div>
  );
}

// ──────────────────────── editor ─────────────────────────────────────

interface I18nFields {
  displayTitle: string;
  displayBody: string;
  displayAttribution: string;
}
const EMPTY_I18N: I18nFields = { displayTitle: '', displayBody: '', displayAttribution: '' };

function StoryEditor({ id }: { id: string }) {
  const authed = useAuthed();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<AdminStory | null>(null);
  const [i18n, setI18n] = useState<Record<Locale, I18nFields>>({ en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N } });
  const [activeLoc, setActiveLoc] = useState<Locale>('en');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  async function reload() {
    try {
      const res = await getStory(authed, id);
      const items = res.items || [];
      const m = items.find((it) => typeof it.sk === 'string' && it.sk === 'META') as AdminStory | undefined;
      if (!m) { setError('not_found'); return; }
      setMeta(m);
      const nextI18n: Record<Locale, I18nFields> = { en: { ...EMPTY_I18N }, ru: { ...EMPTY_I18N }, es: { ...EMPTY_I18N } };
      for (const it of items) {
        const sk = typeof it.sk === 'string' ? it.sk : '';
        if (sk.startsWith('I18N#')) {
          const loc = sk.slice('I18N#'.length) as Locale;
          if (loc === 'en' || loc === 'ru' || loc === 'es') {
            nextI18n[loc] = {
              displayTitle: String((it as { displayTitle?: string }).displayTitle || ''),
              displayBody: String((it as { displayBody?: string }).displayBody || ''),
              displayAttribution: String((it as { displayAttribution?: string }).displayAttribution || ''),
            };
          }
        }
      }
      setI18n(nextI18n);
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
  }, [authed, id]);

  async function saveDisplay(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await patchStory(authed, id, {
        i18n: {
          en: i18n.en,
          ru: i18n.ru,
          es: i18n.es,
        },
      });
      setFeedback({ kind: 'ok', text: 'Display text saved.' });
      await reload();
    } catch (ex) {
      setFeedback({ kind: 'err', text: `Save failed: ${(ex as { error?: string }).error || 'unknown'}` });
    } finally {
      setSaving(false);
    }
  }

  async function act(verb: 'publish' | 'unpublish' | 'revoke' | 'feature' | 'unfeature' | 'anonymize', extra?: Record<string, unknown>) {
    setSaving(true);
    setFeedback(null);
    try {
      if (verb === 'revoke') {
        const reason = prompt('Reason for revocation (shown in internal audit, not public):');
        if (reason === null) { setSaving(false); return; }
        await storyAction(authed, id, verb, { reason });
      } else {
        await storyAction(authed, id, verb, extra);
      }
      setFeedback({ kind: 'ok', text: `Story ${verb} succeeded. Rebuild triggered.` });
      await reload();
    } catch (ex) {
      const err = (ex as { error?: string }).error || 'unknown';
      setFeedback({ kind: 'err', text:
        err === 'consent_missing_text' ? 'Cannot publish: beneficiary did not consent to publication of the testimonial.'
        : err === 'missing_english_display_body' ? 'Cannot publish: English display body is empty. Add it under the EN tab below.'
        : `${verb} failed: ${err}`,
      });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!confirm('Permanently delete this feedback record? This cannot be undone.')) return;
    try {
      await deleteStory(authed, id);
      router.push('/admin/stories');
    } catch (ex) {
      setFeedback({ kind: 'err', text: `Delete failed: ${(ex as { error?: string }).error || 'unknown'}` });
    }
  }

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn&apos;t load story ({error}).</p>;
  if (!meta) return <p className="text-slate">Not found.</p>;

  return (
    <div className="flex flex-col gap-6 max-w-[860px]">
      <div><Link href="/admin/stories" className="text-[13px] text-slate underline">← All stories</Link></div>

      {feedback && (
        <div className={`rounded-lg px-3 py-2 text-[13px] flex items-start gap-2 ${feedback.kind === 'ok' ? 'bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20' : 'bg-[#fdecec] text-red border border-red/30'}`}>
          {feedback.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-extrabold text-navy">Status + publication</h2>
            <StatusPill status={meta.publicationStatus} />
            {meta.featured === 'yes' && <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40 inline-flex items-center gap-1"><Star className="w-3 h-3" /> featured</span>}
            {meta.isMinor && <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-navy border border-line">minor record — name/photo locked</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving || meta.publicationStatus === 'published' || meta.publicationStatus === 'revoked'} onClick={() => act('publish')} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2"><Eye className="w-4 h-4" />Publish</button>
          <button type="button" disabled={saving || meta.publicationStatus !== 'published'} onClick={() => act('unpublish')} className="btn-outline disabled:opacity-60 inline-flex items-center gap-2"><EyeOff className="w-4 h-4" />Unpublish</button>
          <button type="button" disabled={saving || meta.publicationStatus === 'revoked'} onClick={() => act('revoke')} className="btn-outline disabled:opacity-60 inline-flex items-center gap-2 border-red/30 text-red"><Ban className="w-4 h-4" />Revoke</button>
          {meta.featured === 'yes'
            ? <button type="button" disabled={saving} onClick={() => act('unfeature')} className="btn-outline disabled:opacity-60 inline-flex items-center gap-2"><StarOff className="w-4 h-4" />Unfeature</button>
            : <button type="button" disabled={saving || meta.publicationStatus !== 'published'} onClick={() => { const n = prompt('Feature order (lower = earlier, default 0):', '0'); if (n !== null) act('feature', { featuredOrder: Number(n) || 0 }); }} className="btn-outline disabled:opacity-60 inline-flex items-center gap-2"><Star className="w-4 h-4" />Feature on homepage</button>
          }
          <button type="button" disabled={saving} onClick={() => { if (confirm('Anonymize this record? This clears the beneficiary email/name and cannot be undone.')) act('anonymize'); }} className="btn-outline disabled:opacity-60 inline-flex items-center gap-2">Anonymize</button>
        </div>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-3">
        <h2 className="text-lg font-extrabold text-navy">Private feedback (admin-only)</h2>
        <p className="text-[12px] text-slate">Never shown publicly. Read-only — material edits to the beneficiary's words require a new invitation.</p>
        <KV k="Satisfaction" v={meta.satisfaction ? `${meta.satisfaction} / 5` : '—'} />
        <KV k="Assistance received" v={meta.assistanceDescription} multiline />
        <KV k="Outcome" v={meta.outcome} multiline />
        <KV k="Suggestions for improvement" v={meta.suggestions} multiline />
        <KV k="Testimonial (as submitted)" v={meta.testimonial} multiline />
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-3">
        <h2 className="text-lg font-extrabold text-navy">Publication consent</h2>
        <p className="text-[12px] text-slate">Beneficiary's choices at submission time. The backend enforces these at the API boundary — the admin cannot override.</p>
        <ConsentRow k="Publish testimonial text" v={!!meta.consentPublishText} />
        <ConsentRow k="Publish first name / pseudonym" v={!!meta.consentPublishName} locked={!!meta.isMinor} lockedReason="Minor — name never published" />
        <ConsentRow k="Publish identifiable photograph" v={!!meta.consentPublishPhoto} locked={!!meta.isMinor} lockedReason="Minor — photo never published" />
        <KV k="Consent captured" v={`${meta.consentVersion || '?'} · ${meta.consentCapturedAt?.slice(0, 16).replace('T', ' ') || '—'}`} />
        {(meta.revocationLog || []).length > 0 && (
          <div>
            <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Revocation history</div>
            <ul className="text-[13px] text-slate list-disc pl-6 mt-1">
              {(meta.revocationLog || []).map((r, i) => (
                <li key={i}>{r.at.slice(0, 16).replace('T', ' ')} — {r.by} — {r.reason || '(no reason)'}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <form onSubmit={saveDisplay} className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="text-lg font-extrabold text-navy">Public display text</h2>
          <div className="flex gap-1 text-[12px] font-semibold border border-line rounded-full p-1">
            {LOCALES.map((l) => (
              <button key={l} type="button" onClick={() => setActiveLoc(l)} className={`px-3 py-1 rounded-full ${activeLoc === l ? 'bg-navy text-white' : 'text-navy'}`}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
        <p className="text-[12px] text-slate">
          This is what appears on the public /stories/ page. English is required for publication. Translations are optional — if a visitor's locale is empty, we fall back to English. Material edits here should be re-attested by the beneficiary.
        </p>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Display title ({activeLoc.toUpperCase()})</span>
          <input type="text" maxLength={160} value={i18n[activeLoc].displayTitle} onChange={(e) => setI18n({ ...i18n, [activeLoc]: { ...i18n[activeLoc], displayTitle: e.target.value } })} className="input-field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Display body ({activeLoc.toUpperCase()})</span>
          <textarea rows={6} maxLength={5000} value={i18n[activeLoc].displayBody} onChange={(e) => setI18n({ ...i18n, [activeLoc]: { ...i18n[activeLoc], displayBody: e.target.value } })} className="input-field" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">
            Attribution ({activeLoc.toUpperCase()}){' '}
            {!meta.consentPublishName && <span className="text-red font-normal normal-case">— beneficiary did NOT consent to naming; this field is stripped at the API</span>}
          </span>
          <input type="text" maxLength={160} value={i18n[activeLoc].displayAttribution} onChange={(e) => setI18n({ ...i18n, [activeLoc]: { ...i18n[activeLoc], displayAttribution: e.target.value } })} className="input-field" disabled={!meta.consentPublishName} />
        </label>
        <div>
          <button type="submit" disabled={saving} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2">
            {saving ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</> : 'Save display text'}
          </button>
        </div>
      </form>

      <PhotoSection meta={meta} onChange={reload} setFeedback={setFeedback} />

      <section className="bg-white border border-red/30 rounded-2xl p-5 flex flex-col gap-2">
        <h3 className="text-sm font-extrabold text-red">Danger zone</h3>
        <p className="text-[12px] text-slate">Permanent deletion removes all rows under this story id. Prefer Anonymize or Revoke unless the record was created by mistake.</p>
        <div><button type="button" onClick={onDelete} className="inline-flex items-center gap-2 text-[13px] font-bold text-red hover:underline"><Trash2 className="w-4 h-4" /> Delete permanently</button></div>
      </section>
    </div>
  );
}

function PhotoSection({ meta, onChange, setFeedback }: { meta: AdminStory; onChange: () => Promise<void>; setFeedback: (f: { kind: 'ok' | 'err'; text: string } | null) => void }) {
  const authed = useAuthed();
  const id = meta.pk.slice('STORY#'.length);
  const [busy, setBusy] = useState(false);
  const canPublish = !meta.isMinor && meta.consentPublishPhoto === true;

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!/^image\/jpe?g$/i.test(file.type)) {
      setFeedback({ kind: 'err', text: 'Photo must be a JPEG (.jpg / .jpeg). The backend EXIF-strips server-side; PNG / HEIC are rejected.' });
      return;
    }
    if (file.size > 4.5 * 1024 * 1024) {
      setFeedback({ kind: 'err', text: `Photo is ${(file.size / 1024 / 1024).toFixed(1)} MB — max is 4.5 MB (Lambda request-body limit after base64 encoding).` });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const buf = await file.arrayBuffer();
      const b64 = arrayBufferToBase64(buf);
      await uploadStoryPhoto(authed, id, { photoBase64: b64, contentType: 'image/jpeg', filename: file.name });
      setFeedback({ kind: 'ok', text: 'Photo uploaded. EXIF stripped. The public derivative is live immediately; static HTML updates on the next rebuild.' });
      await onChange();
    } catch (ex) {
      const err = (ex as { error?: string }).error || 'unknown';
      setFeedback({ kind: 'err', text:
        err === 'consent_missing_photo' ? 'Beneficiary did not consent to photo publication.'
        : err === 'minor_photo_blocked' ? 'Cannot upload: this story is about a child; photos are permanently blocked.'
        : err === 'not_jpeg' ? 'File is not a valid JPEG (magic-byte check failed).'
        : err === 'photo_too_large' ? 'Photo exceeds 7 MB.'
        : `Upload failed: ${err}`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function onRemove() {
    if (!confirm('Remove the published photo? The private original is retained for audit.')) return;
    setBusy(true);
    try {
      await deleteStoryPhoto(authed, id);
      setFeedback({ kind: 'ok', text: 'Photo removed from the public site.' });
      await onChange();
    } catch (ex) {
      setFeedback({ kind: 'err', text: `Remove failed: ${(ex as { error?: string }).error || 'unknown'}` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
      <h2 className="text-lg font-extrabold text-navy">Photograph</h2>
      {!canPublish ? (
        <p className="text-[13px] text-slate">
          Photo uploads are {meta.isMinor ? 'permanently blocked for stories about children' : 'unavailable because the beneficiary did not consent to photo publication'}. No upload surface shown.
        </p>
      ) : (
        <>
          <p className="text-[12px] text-slate">JPEG only, max 4.5 MB. The backend removes EXIF metadata (GPS, device info) before writing. Private original is retained for audit; public derivative is removed on unpublish or revoke.</p>
          {meta.publicPhotoUrl && (
            <div className="flex items-start gap-4 bg-mist p-3 rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={meta.publicPhotoUrl} alt="" className="w-32 h-32 object-cover rounded-lg" />
              <div className="flex flex-col gap-2 min-w-0">
                <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Public URL</div>
                <a href={meta.publicPhotoUrl} target="_blank" rel="noopener noreferrer" className="text-[12px] text-navy underline break-all">{meta.publicPhotoUrl}</a>
                <button type="button" onClick={onRemove} disabled={busy} className="btn-outline inline-flex items-center gap-2 border-red/30 text-red disabled:opacity-60 self-start">
                  <Trash2 className="w-4 h-4" /> Remove photo
                </button>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            <label className="btn-primary inline-flex items-center gap-2 cursor-pointer">
              {busy ? <><Loader2 className="w-4 h-4 animate-spin" />Uploading…</> : meta.publicPhotoUrl ? 'Replace photo' : 'Upload photo'}
              <input type="file" accept="image/jpeg" onChange={onPick} className="hidden" disabled={busy} />
            </label>
          </div>
        </>
      )}
    </section>
  );
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  // Chunked base64 to avoid stack overflow on large files.
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

function KV({ k, v, multiline }: { k: string; v?: string | number | null; multiline?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">{k}</span>
      {multiline ? (
        <div className="text-[14px] text-ink whitespace-pre-wrap leading-relaxed">{v || <span className="text-slate italic">—</span>}</div>
      ) : (
        <div className="text-[14px] text-ink">{v || '—'}</div>
      )}
    </div>
  );
}

function ConsentRow({ k, v, locked, lockedReason }: { k: string; v: boolean; locked?: boolean; lockedReason?: string }) {
  return (
    <div className="flex items-center gap-3 text-[14px]">
      {v && !locked ? (
        <span className="inline-flex items-center gap-1 text-[#1F6F3F] font-bold"><CheckCircle2 className="w-4 h-4" />Yes</span>
      ) : (
        <span className="inline-flex items-center gap-1 text-slate font-bold"><Ban className="w-4 h-4" />{locked ? 'Locked' : 'No'}</span>
      )}
      <span>{k}{locked && lockedReason ? <span className="text-[12px] text-slate italic ml-2">({lockedReason})</span> : null}</span>
    </div>
  );
}
