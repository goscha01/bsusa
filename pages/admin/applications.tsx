import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ChevronRight, Loader2, AlertCircle, CheckCircle2, Plus, Edit3, Trash2 } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import {
  listApplications,
  getApplication,
  createApplication,
  updateApplicationStatus,
  confirmPlacement,
  cancelPlacement,
  addApplicationNote,
  referApplication,
  patchApplicant,
  deleteApplication,
  anonymizeApplication,
  listOpportunities,
  getOpportunityForm,
  type AdminApplication,
  type AdminOpportunityMeta,
  type AdminFormField,
} from '../../lib/admin/client';
import { DynamicField } from '../../components/OpportunityApplicationForm';
import { isFormFieldVisible, type FormField } from '../../lib/opportunities-client';

const STATUSES = [
  'submitted',
  'under_review',
  'additional_info_requested',
  'referred_to_partner',
  'assessment_scheduled',
  'placement_confirmed',
  'service_in_progress',
  'completed',
  'waitlisted',
  'declined',
  'withdrawn',
];

export default function AdminApplicationsPage() {
  const router = useRouter();
  const id = typeof router.query.id === 'string' ? router.query.id : null;
  const action = typeof router.query.action === 'string' ? router.query.action : null;

  return (
    <AdminLayout title={id ? 'Application' : action === 'new' ? 'Add application manually' : 'Applications'}>
      {id ? <ApplicationDetail id={id} /> : action === 'new' ? <NewApplication /> : <ApplicationList />}
    </AdminLayout>
  );
}

// ─────────────────────────── List ─────────────────────────────────

function ApplicationList() {
  const authed = useAuthed();
  const router = useRouter();
  const [items, setItems] = useState<AdminApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const statusFilter = typeof router.query.status === 'string' ? router.query.status : '';

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await listApplications(authed);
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

  const filtered = useMemo(
    () => (statusFilter ? items.filter((a) => a.currentStatus === statusFilter) : items),
    [items, statusFilter],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <Link
            href="/admin/applications"
            className={`text-[13px] font-bold px-2 py-1 rounded ${!statusFilter ? 'bg-navy text-white' : 'text-navy hover:bg-mist'}`}
          >
            All ({items.length})
          </Link>
          {STATUSES.map((s) => {
            const count = items.filter((a) => a.currentStatus === s).length;
            if (count === 0 && s !== statusFilter) return null;
            return (
              <Link
                key={s}
                href={{ pathname: '/admin/applications', query: { status: s } }}
                className={`text-[13px] font-bold px-2 py-1 rounded ${statusFilter === s ? 'bg-navy text-white' : 'text-navy hover:bg-mist'}`}
              >
                {s} ({count})
              </Link>
            );
          })}
        </div>
        <Link
          href={{ pathname: '/admin/applications', query: { action: 'new' } }}
          className="btn-red inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Add application manually
        </Link>
      </div>

      {loading ? (
        <p className="text-slate">Loading…</p>
      ) : error ? (
        <p className="text-red">Couldn't load applications ({error}).</p>
      ) : filtered.length === 0 ? (
        <p className="text-slate">No applications match this filter.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {filtered.map((a) => {
            const id = a.pk?.slice(4);
            return (
              <li key={a.pk}>
                <Link
                  href={{ pathname: '/admin/applications', query: { id } }}
                  className="bg-white border border-line rounded-2xl p-4 flex items-center justify-between gap-4 hover:border-navy transition-colors"
                >
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-navy truncate">
                        {a.applicant?.parentFirstName} {a.applicant?.parentLastName}
                      </span>
                      <StatusPill status={a.currentStatus} />
                      {a.createdByAdmin && (
                        <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full bg-mist text-navy border border-line">
                          admin-entered
                        </span>
                      )}
                      {a.preexistingPlacement && (
                        <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40">
                          pre-existing
                        </span>
                      )}
                    </div>
                    <div className="text-[13px] text-slate truncate">
                      {a.applicant?.email} • {a.opportunitySlug} • {a.createdAt?.slice(0, 10)}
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

// ─────────────────────────── Detail ───────────────────────────────

function ApplicationDetail({ id }: { id: string }) {
  const authed = useAuthed();
  const [app, setApp] = useState<AdminApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [newStatus, setNewStatus] = useState('');
  const [feedback, setFeedback] = useState<null | { kind: 'ok' | 'err'; text: string }>(null);

  async function reload() {
    try {
      const res = await getApplication(authed, id);
      setApp(res.item);
    } catch (err) {
      setError((err as { error?: string }).error || 'load_failed');
    }
  }

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getApplication(authed, id);
        if (!cancelled) setApp(res.item);
      } catch (err) {
        if (!cancelled) setError((err as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authed, id]);

  async function doStatusChange() {
    if (!app || !newStatus) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateApplicationStatus(authed, id, {
        fromStatus: app.currentStatus,
        status: newStatus,
        note: note.trim() || undefined,
      });
      setNote('');
      setNewStatus('');
      setFeedback({ kind: 'ok', text: `Status moved to ${newStatus}` });
      await reload();
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as { error?: string }).error || 'failed' });
    } finally {
      setBusy(false);
    }
  }

  async function doConfirmPlacement(preexisting: boolean) {
    if (!app) return;
    if (!preexisting) {
      const msg =
        'Confirming this placement will DECREMENT the announced capacity counter by 1. ' +
        'Only confirm when the provider has formally accepted this family. Continue?';
      if (!window.confirm(msg)) return;
    } else {
      const msg =
        'Mark this as a pre-existing placement — the application moves to "placement_confirmed" ' +
        'but the announced capacity is NOT reduced. Use this only for families who were ' +
        'referred to the provider before the opportunity catalog existed. Continue?';
      if (!window.confirm(msg)) return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await confirmPlacement(authed, id, {
        note: note.trim() || undefined,
        skipCapacityIncrement: preexisting,
      });
      setNote('');
      setFeedback({ kind: 'ok', text: preexisting ? 'Placement confirmed (pre-existing — capacity unchanged)' : 'Placement confirmed' });
      await reload();
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as { error?: string }).error || 'failed' });
    } finally {
      setBusy(false);
    }
  }

  async function doCancelPlacement() {
    if (!app) return;
    const to = window.prompt('Return application to which status? (default: declined)', 'declined') || 'declined';
    if (!window.confirm(`Cancel placement and move to "${to}"?`)) return;
    setBusy(true);
    setFeedback(null);
    try {
      await cancelPlacement(authed, id, { newStatus: to, note: note.trim() || undefined });
      setNote('');
      setFeedback({ kind: 'ok', text: 'Placement cancelled' });
      await reload();
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as { error?: string }).error || 'failed' });
    } finally {
      setBusy(false);
    }
  }

  async function doAddNote() {
    if (!note.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await addApplicationNote(authed, id, note.trim());
      setNote('');
      setFeedback({ kind: 'ok', text: 'Note added' });
      await reload();
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as { error?: string }).error || 'failed' });
    } finally {
      setBusy(false);
    }
  }

  async function doRefer() {
    if (!app) return;
    if (app.consents?.shareWithProvider !== true) {
      alert(
        'Cannot refer this applicant: they did NOT consent to sharing their information with the provider.',
      );
      return;
    }
    if (
      !window.confirm(
        'Mark this application as referred to the partner (status → referred_to_partner). ' +
          'This records the intent in the audit log. The actual email to the provider is sent separately.',
      )
    )
      return;
    setBusy(true);
    setFeedback(null);
    try {
      await referApplication(authed, id, note.trim() || undefined);
      setNote('');
      setFeedback({ kind: 'ok', text: 'Marked as referred_to_partner' });
      await reload();
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as { error?: string }).error || 'failed' });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="text-slate">Loading…</p>;
  if (error) return <p className="text-red">Couldn't load application ({error}).</p>;
  if (!app) return <p className="text-slate">Not found.</p>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/applications" className="text-[13px] text-slate underline">
          ← All applications
        </Link>
      </div>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-extrabold text-navy">
            {app.applicant.parentFirstName} {app.applicant.parentLastName}
          </h2>
          <StatusPill status={app.currentStatus} />
          {app.createdByAdmin && (
            <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full bg-mist text-navy border border-line">
              admin-entered by {app.createdByAdminEmail}
            </span>
          )}
          {app.preexistingPlacement && (
            <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40">
              pre-existing — not counted against announced capacity
            </span>
          )}
          <div className="ml-auto flex gap-2">
            <ApplicantEditButton app={app} reload={reload} setFeedback={setFeedback} />
            <DangerZoneMenu app={app} />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 text-[14px]">
          <KV k="Opportunity" v={app.opportunitySlug} />
          <KV k="Reference id" v={app.pk?.slice(4)} mono />
          <KV k="Email" v={app.applicant.email} />
          <KV k="Phone" v={app.applicant.phone || '—'} />
          <KV k="Preferred language" v={app.applicant.preferredLanguage || '—'} />
          <KV k="County / ZIP" v={`${app.applicant.county || '—'} / ${app.applicant.zip || '—'}`} />
          <KV k="Submitted" v={app.createdAt?.slice(0, 19).replace('T', ' ')} />
          {app.placementConfirmedAt && <KV k="Placement confirmed" v={app.placementConfirmedAt?.slice(0, 19).replace('T', ' ')} />}
          {app.placementCancelledAt && <KV k="Placement cancelled" v={app.placementCancelledAt?.slice(0, 19).replace('T', ' ')} />}
        </div>
        {app.opportunityAnswers && Object.keys(app.opportunityAnswers).length > 0 && (
          <AnswersPanel app={app} />
        )}
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-2">
        <h3 className="text-lg font-extrabold text-navy">Consents</h3>
        <ul className="text-[14px]">
          <li>Privacy policy: {app.consents?.privacy ? '✓' : '✗'}</li>
          <li>Contact by foundation: {app.consents?.contactByFoundation ? '✓' : '✗'}</li>
          <li>
            Share with provider:{' '}
            <strong className={app.consents?.shareWithProvider ? 'text-navy' : 'text-red'}>
              {app.consents?.shareWithProvider ? '✓ granted' : '✗ NOT GRANTED — cannot refer'}
            </strong>
          </li>
          {app.consents?.source && (
            <li className="text-[12px] text-slate mt-1">
              Source: {app.consents.source}
              {app.consents.attestedByAdmin ? ` (${app.consents.attestedByAdmin})` : ''}
            </li>
          )}
        </ul>
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h3 className="text-lg font-extrabold text-navy">Actions</h3>

        <div className="flex flex-col gap-2">
          <label className="text-[12px] uppercase tracking-wider font-bold text-slate/80">
            Note (optional — attached to the next action's history entry)
          </label>
          <textarea
            rows={2}
            className="input-field"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Status transition</div>
          <div className="flex flex-wrap gap-2">
            <select className="input-field max-w-[260px]" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
              <option value="">(choose new status)</option>
              {STATUSES.filter((s) => s !== app.currentStatus && s !== 'placement_confirmed').map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button type="button" onClick={doStatusChange} disabled={busy || !newStatus} className="btn-navy disabled:opacity-60">
              Apply
            </button>
          </div>
          <p className="text-[12px] text-slate/80">
            Use the dedicated placement buttons below for placement_confirmed /
            placement_cancelled — those touch the opportunity capacity counter
            transactionally.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Placement</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => doConfirmPlacement(false)}
              disabled={busy || app.currentStatus === 'placement_confirmed'}
              className="btn-red disabled:opacity-60"
            >
              Confirm placement (reduces capacity)
            </button>
            <button
              type="button"
              onClick={() => doConfirmPlacement(true)}
              disabled={busy || app.currentStatus === 'placement_confirmed'}
              className="btn-outline disabled:opacity-60"
            >
              Confirm as pre-existing (keeps capacity)
            </button>
            <button
              type="button"
              onClick={doCancelPlacement}
              disabled={busy || app.currentStatus !== 'placement_confirmed'}
              className="btn-outline disabled:opacity-60"
            >
              Cancel placement
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Provider referral</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={doRefer}
              disabled={busy || app.currentStatus === 'referred_to_partner' || !app.consents?.shareWithProvider}
              className="btn-navy disabled:opacity-60"
            >
              Mark as referred to partner
            </button>
          </div>
          <p className="text-[12px] text-slate/80">
            Records the intent + writes an audit entry. The actual email to
            the provider is composed and sent OUT OF BAND by the admin (via
            their Workspace mail client) to keep the referral email trail
            attached to the admin's identity.
          </p>
        </div>

        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Internal note</div>
          <button type="button" onClick={doAddNote} disabled={busy || !note.trim()} className="btn-outline disabled:opacity-60 self-start">
            Add note
          </button>
        </div>

        {feedback && (
          <div
            className={`rounded-lg px-3 py-2 text-[13px] flex items-start gap-2 ${
              feedback.kind === 'ok' ? 'bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20' : 'bg-[#fdecec] text-red border border-red/30'
            }`}
          >
            {feedback.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />}
            <span>{feedback.text}</span>
          </div>
        )}
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-3">
        <h3 className="text-lg font-extrabold text-navy">Status history</h3>
        <ol className="flex flex-col gap-2 text-[13px]">
          {(app.statusHistory || []).map((h, i) => (
            <li key={i} className="border-l-2 border-line pl-3">
              <div className="flex items-center gap-2">
                <StatusPill status={h.status} />
                <span className="text-slate">{h.at?.slice(0, 19).replace('T', ' ')}</span>
                <span className="text-slate">· {h.byEmail}</span>
                {h.preexistingPlacement && (
                  <span className="text-[10px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40">
                    pre-existing
                  </span>
                )}
              </div>
              {h.note && <div className="text-slate mt-0.5">{h.note}</div>}
            </li>
          ))}
        </ol>
      </section>

      {(app.internalNotes || []).length > 0 && (
        <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-3">
          <h3 className="text-lg font-extrabold text-navy">Internal notes</h3>
          <ul className="flex flex-col gap-3 text-[13px]">
            {(app.internalNotes || []).map((n, i) => (
              <li key={i} className="bg-mist rounded-lg p-3">
                <div className="text-slate text-[12px]">
                  {n.at?.slice(0, 19).replace('T', ' ')} · {n.byEmail}
                </div>
                <div className="mt-1 whitespace-pre-wrap">{n.note}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ─────────────────────── New application form ─────────────────────

function NewApplication() {
  const authed = useAuthed();
  const router = useRouter();
  const [opps, setOpps] = useState<AdminOpportunityMeta[]>([]);
  const [slug, setSlug] = useState('');
  const [parentFirstName, setParentFirstName] = useState('');
  const [parentLastName, setParentLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [county, setCounty] = useState('');
  const [zip, setZip] = useState('');
  const [schemaFields, setSchemaFields] = useState<AdminFormField[]>([]);
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string | boolean>>({});
  const [consentShareWithProvider, setConsentShareWithProvider] = useState(true);
  const [markAsPreexisting, setMarkAsPreexisting] = useState(false);
  const [preexistingInitialStatus, setPreexistingInitialStatus] = useState<
    'referred_to_partner' | 'assessment_scheduled' | 'placement_confirmed'
  >('referred_to_partner');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!authed.getIdToken()) return;
    (async () => {
      try {
        const res = await listOpportunities(authed);
        setOpps(res.items || []);
        if (res.items?.[0]) setSlug(String(res.items[0].pk).slice(4));
      } catch {
        /* ignore */
      }
    })();
  }, [authed]);

  // Load the selected opportunity's FORM schema so custom + conditional
  // questions render the same way they do for public applicants.
  useEffect(() => {
    if (!slug || !authed.getIdToken()) {
      setSchemaFields([]);
      return;
    }
    let cancelled = false;
    setSchemaLoading(true);
    (async () => {
      try {
        const res = await getOpportunityForm(authed, slug);
        if (!cancelled) {
          setSchemaFields(res.fields || []);
          // Reset answers when switching opportunities to avoid leaking
          // values from one schema into another.
          setAnswers({});
        }
      } catch {
        if (!cancelled) setSchemaFields([]);
      } finally {
        if (!cancelled) setSchemaLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [authed, slug]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!slug || !parentFirstName || !parentLastName) {
      setErr('Please fill in the required fields.');
      return;
    }
    // Mirror the public form's required-check — skip invisible fields.
    for (const field of schemaFields) {
      if (!field.required) continue;
      if (!isFormFieldVisible(field as unknown as FormField, answers)) continue;
      const v = answers[field.id];
      const empty = v === undefined || v === null || v === '' || v === false;
      if (empty) {
        setErr(`"${field.i18n?.en?.label || field.id}" is required by this opportunity's schema.`);
        return;
      }
    }
    setSubmitting(true);
    setErr(null);
    try {
      // Serialize answers from the dynamic schema. Hidden fields are
      // skipped — mirrors public-form behavior.
      const serialized: Record<string, string | number | boolean> = {};
      for (const field of schemaFields) {
        if (!isFormFieldVisible(field as unknown as FormField, answers)) continue;
        const v = answers[field.id];
        if (v === undefined || v === '') continue;
        if (field.type === 'number') {
          const n = typeof v === 'number' ? v : Number(v);
          if (Number.isFinite(n)) serialized[field.id] = n;
        } else if (field.type === 'checkbox') {
          serialized[field.id] = v === true || v === 'true';
        } else if (typeof v === 'string') {
          serialized[field.id] = v.trim();
        }
      }
      const res = await createApplication(authed, {
        opportunitySlug: slug,
        parentFirstName: parentFirstName.trim(),
        parentLastName: parentLastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        preferredLanguage,
        county: county.trim(),
        zip: zip.trim(),
        opportunityAnswers: serialized,
        consentShareWithProvider,
        locale: 'en',
        markAsPreexisting,
        initialStatus: markAsPreexisting ? preexistingInitialStatus : undefined,
        note: note.trim() || undefined,
      });
      router.push({ pathname: '/admin/applications', query: { id: res.id } });
    } catch (e2) {
      setErr((e2 as { error?: string }).error || 'failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6 max-w-[760px]">
      <div>
        <Link href="/admin/applications" className="text-[13px] text-slate underline">
          ← All applications
        </Link>
      </div>
      <p className="text-[14px] text-slate">
        Record an application for a beneficiary who contacted the foundation
        outside the website. You are attesting to their consent on their
        behalf — this is logged in the audit record.
      </p>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Opportunity + handling</h2>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Opportunity</span>
          <select className="input-field" value={slug} onChange={(e) => setSlug(e.target.value)} required>
            <option value="">—</option>
            {opps.map((o) => (
              <option key={o.pk} value={String(o.pk).slice(4)}>
                {String(o.pk).slice(4)}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-flex items-start gap-3 text-ink">
          <input type="checkbox" className="mt-1" checked={markAsPreexisting} onChange={(e) => setMarkAsPreexisting(e.target.checked)} />
          <span className="text-sm leading-[1.6]">
            <strong className="text-navy">Pre-existing beneficiary</strong>
            <br />
            <span className="text-slate text-[13px]">
              Check this ONLY if the family was referred to the provider
              before the opportunity catalog launched. This flag is{' '}
              <strong>sticky</strong> — future placement confirmations on
              this application will not consume one of the announced
              capacity slots.
            </span>
          </span>
        </label>

        {markAsPreexisting && (
          <label className="flex flex-col gap-1 ml-7">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">
              Initial status
            </span>
            <select
              className="input-field max-w-[320px]"
              value={preexistingInitialStatus}
              onChange={(e) =>
                setPreexistingInitialStatus(
                  e.target.value as
                    | 'referred_to_partner'
                    | 'assessment_scheduled'
                    | 'placement_confirmed',
                )
              }
            >
              <option value="referred_to_partner">
                Referred to partner (default — not yet accepted)
              </option>
              <option value="assessment_scheduled">
                Assessment scheduled (provider is evaluating the family)
              </option>
              <option value="placement_confirmed">
                Placement confirmed (lessons already active)
              </option>
            </select>
            <span className="text-[12px] text-slate">
              Use <code>referred_to_partner</code> for families who have been
              referred but the provider has not yet accepted them.
            </span>
          </label>
        )}
      </section>

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Applicant</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">First name</span>
            <input className="input-field" required maxLength={80} value={parentFirstName} onChange={(e) => setParentFirstName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Last name</span>
            <input className="input-field" required maxLength={80} value={parentLastName} onChange={(e) => setParentLastName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Email</span>
            <input type="email" className="input-field" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Phone</span>
            <input type="tel" className="input-field" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Preferred language</span>
            <select className="input-field" value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)}>
              <option value="English">English</option>
              <option value="Russian">Russian</option>
              <option value="Spanish">Spanish</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">County / ZIP</span>
            <div className="flex gap-2">
              <input className="input-field flex-1" placeholder="County" maxLength={80} value={county} onChange={(e) => setCounty(e.target.value)} />
              <input className="input-field w-28" placeholder="ZIP" maxLength={10} value={zip} onChange={(e) => setZip(e.target.value)} />
            </div>
          </label>
        </div>
      </section>

      {/* Opportunity-specific custom questions — rendered from the live
          FORM schema of the selected opportunity, exactly as the public
          applicant sees them. This includes any conditional-visibility
          rules the operator configured. */}
      {(schemaLoading || schemaFields.length > 0) && (
        <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
          <h2 className="text-lg font-extrabold text-navy">Opportunity-specific questions</h2>
          {schemaLoading ? (
            <p className="text-slate text-sm"><Loader2 className="w-4 h-4 animate-spin inline-block mr-2" />Loading schema…</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {schemaFields
                .filter((f) => isFormFieldVisible(f as unknown as FormField, answers))
                .map((field) => (
                  <DynamicField
                    key={field.id}
                    field={field as unknown as FormField}
                    value={answers[field.id]}
                    onChange={(v) => setAnswers((prev) => ({ ...prev, [field.id]: v }))}
                    locale="en"
                    dictForm={{}}
                    labelCls="text-sm font-bold text-navy"
                  />
                ))}
            </div>
          )}
        </section>
      )}

      <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
        <h2 className="text-lg font-extrabold text-navy">Admin attestation</h2>
        <p className="text-[13px] text-slate">
          By submitting this form you attest that the applicant consented to
          BSUSA recording and contacting them. Privacy + contact-by-foundation
          consents are implied; sharing with the provider is explicit:
        </p>
        <label className="inline-flex items-start gap-3 text-ink">
          <input type="checkbox" className="mt-1" checked={consentShareWithProvider} onChange={(e) => setConsentShareWithProvider(e.target.checked)} />
          <span className="text-sm">Applicant consented to sharing their information with the provider.</span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Note (optional, appears in history)</span>
          <textarea rows={2} className="input-field" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </section>

      {err && (
        <div className="rounded-lg bg-[#fdecec] border border-red/30 px-3 py-2 text-[13px] text-red flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{err}</span>
        </div>
      )}

      <button type="submit" disabled={submitting} className="btn-red self-start disabled:opacity-60">
        {submitting ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Creating…
          </>
        ) : (
          'Create application'
        )}
      </button>
    </form>
  );
}

// ─────────────────────── Shared bits ──────────────────────────────

// ─────────────── Applicant edit + danger zone (delete/anonymize) ───

function ApplicantEditButton({
  app,
  reload,
  setFeedback,
}: {
  app: AdminApplication;
  reload: () => Promise<void>;
  setFeedback: (f: null | { kind: 'ok' | 'err'; text: string }) => void;
}) {
  const authed = useAuthed();
  const [open, setOpen] = useState(false);
  const [parentFirstName, setParentFirstName] = useState(app.applicant.parentFirstName || '');
  const [parentLastName, setParentLastName] = useState(app.applicant.parentLastName || '');
  const [email, setEmail] = useState(app.applicant.email || '');
  const [phone, setPhone] = useState(app.applicant.phone || '');
  const [preferredLanguage, setPreferredLanguage] = useState(app.applicant.preferredLanguage || 'English');
  const [county, setCounty] = useState(app.applicant.county || '');
  const [zip, setZip] = useState(app.applicant.zip || '');
  const [answers, setAnswers] = useState<Record<string, string | number | boolean>>(
    (app.opportunityAnswers as Record<string, string | number | boolean>) || {},
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const res = await patchApplicant(authed, app.pk.slice(4), {
        applicant: { parentFirstName, parentLastName, email, phone, preferredLanguage, county, zip },
        opportunityAnswers: answers,
        reason,
      });
      setFeedback({ kind: 'ok', text: `Applicant updated (${res.changed.length} field${res.changed.length === 1 ? '' : 's'} changed).` });
      setOpen(false);
      await reload();
    } catch (e) {
      setFeedback({ kind: 'err', text: (e as { error?: string }).error || 'failed' });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[13px] font-bold text-navy hover:text-red">
        <Edit3 className="w-4 h-4" /> Edit
      </button>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-start justify-center p-6 overflow-y-auto">
      <div className="bg-white rounded-2xl p-6 max-w-[640px] w-full flex flex-col gap-4 my-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-navy">Edit applicant</h3>
          <button type="button" onClick={() => setOpen(false)} className="text-slate hover:text-red text-[13px]">Cancel</button>
        </div>
        <p className="text-[12px] text-slate">
          Edits are recorded in the application&apos;s internal notes with a field-level diff + your reason. Consents cannot
          be edited — they are the applicant&apos;s attestation at submission and immutable by design.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <SmallField label="First name"><input className="input-field" value={parentFirstName} onChange={(e) => setParentFirstName(e.target.value)} /></SmallField>
          <SmallField label="Last name"><input className="input-field" value={parentLastName} onChange={(e) => setParentLastName(e.target.value)} /></SmallField>
          <SmallField label="Email"><input type="email" className="input-field" value={email} onChange={(e) => setEmail(e.target.value)} /></SmallField>
          <SmallField label="Phone"><input type="tel" className="input-field" value={phone} onChange={(e) => setPhone(e.target.value)} /></SmallField>
          <SmallField label="Preferred language">
            <select className="input-field" value={preferredLanguage} onChange={(e) => setPreferredLanguage(e.target.value)}>
              <option value="English">English</option>
              <option value="Russian">Russian</option>
              <option value="Spanish">Spanish</option>
            </select>
          </SmallField>
          <SmallField label="County"><input className="input-field" value={county} onChange={(e) => setCounty(e.target.value)} /></SmallField>
          <SmallField label="ZIP"><input className="input-field" value={zip} onChange={(e) => setZip(e.target.value)} /></SmallField>
        </div>
        {Object.keys(answers).length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Opportunity answers</div>
            {Object.entries(answers).map(([k, v]) => (
              <SmallField key={k} label={k}>
                <input className="input-field" value={typeof v === 'object' ? JSON.stringify(v) : String(v)}
                  onChange={(e) => {
                    const val = typeof v === 'number' ? Number(e.target.value) : typeof v === 'boolean' ? e.target.value === 'true' : e.target.value;
                    setAnswers({ ...answers, [k]: val });
                  }} />
              </SmallField>
            ))}
          </div>
        )}
        <SmallField label="Reason for edit (required — stored in internal notes)">
          <input className="input-field" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. applicant called with corrected email" />
        </SmallField>
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={() => setOpen(false)} className="btn-outline">Cancel</button>
          <button type="button" onClick={save} disabled={busy || !reason.trim()} className="btn-red disabled:opacity-60">
            {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

function DangerZoneMenu({ app }: { app: AdminApplication }) {
  const authed = useAuthed();
  const router = useRouter();
  const [mode, setMode] = useState<'closed' | 'confirm-delete' | 'confirm-anonymize'>('closed');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function doDelete() {
    setBusy(true);
    setErr(null);
    try {
      const res = await deleteApplication(authed, app.pk.slice(4));
      router.push({
        pathname: '/admin/applications',
        query: { deleted: '1', capacityRestored: res.capacityRestored ? '1' : '0' },
      });
    } catch (e) {
      setErr((e as { error?: string }).error || 'failed');
    } finally {
      setBusy(false);
    }
  }

  async function doAnonymize() {
    if (!reason.trim()) {
      setErr('Reason required');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await anonymizeApplication(authed, app.pk.slice(4), reason.trim());
      router.push({ pathname: '/admin/applications', query: { id: app.pk.slice(4) } });
      setMode('closed');
    } catch (e) {
      setErr((e as { error?: string }).error || 'failed');
    } finally {
      setBusy(false);
    }
  }

  if (mode === 'closed') {
    return (
      <div className="flex gap-2">
        <button type="button" onClick={() => setMode('confirm-anonymize')} className="inline-flex items-center gap-1 text-[13px] font-bold text-navy hover:text-red">
          Anonymize
        </button>
        <button type="button" onClick={() => setMode('confirm-delete')} className="inline-flex items-center gap-1 text-[13px] font-bold text-red hover:underline">
          <Trash2 className="w-4 h-4" /> Delete
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl p-6 max-w-[520px] w-full flex flex-col gap-4">
        {mode === 'confirm-delete' ? (
          <>
            <h3 className="text-lg font-extrabold text-red">Delete application permanently</h3>
            <p className="text-[14px] text-ink">
              You are about to <strong>permanently delete</strong> the application for{' '}
              <strong>{app.applicant.parentFirstName} {app.applicant.parentLastName}</strong>.
            </p>
            <ul className="text-[13px] text-slate list-disc pl-6 space-y-1">
              <li>The application record will be removed from DynamoDB.</li>
              {app.currentStatus === 'placement_confirmed' && !app.preexistingPlacement && (
                <li className="text-navy font-semibold">Capacity will be restored (+1 slot).</li>
              )}
              {app.preexistingPlacement && (
                <li>This was a pre-existing placement — capacity is NOT affected.</li>
              )}
              <li>Audit log records the deletion (365-day retention).</li>
              <li>Internal notes + status history are lost.</li>
            </ul>
            {err && <div className="text-[13px] text-red">{err}</div>}
            <div className="flex gap-3 justify-end">
              <button type="button" onClick={() => setMode('closed')} className="btn-outline">Cancel</button>
              <button type="button" onClick={doDelete} disabled={busy} className="btn-red disabled:opacity-60">
                {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Deleting…</> : 'Delete permanently'}
              </button>
            </div>
          </>
        ) : (
          <>
            <h3 className="text-lg font-extrabold text-navy">Anonymize applicant PII</h3>
            <p className="text-[14px] text-ink">
              Scrub name, email, phone, county, ZIP and opportunity answers while keeping the application shell
              (status, dates, consents attestation record, audit trail) for retention / reporting purposes.
            </p>
            <SmallField label="Reason (required — stored in internal notes)">
              <input className="input-field" value={reason} onChange={(e) => setReason(e.target.value)} />
            </SmallField>
            {err && <div className="text-[13px] text-red">{err}</div>}
            <div className="flex gap-3 justify-end">
              <button type="button" onClick={() => setMode('closed')} className="btn-outline">Cancel</button>
              <button type="button" onClick={doAnonymize} disabled={busy || !reason.trim()} className="btn-red disabled:opacity-60">
                {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Anonymizing…</> : 'Anonymize'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function SmallField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">{label}</span>
      {children}
    </label>
  );
}

/**
 * Renders opportunity answers using the schema snapshot captured at
 * submit time — so even if the admin later renamed questions or
 * changed dropdown options, the record shown here matches what the
 * beneficiary actually saw + answered.
 *
 * Fallback for legacy pre-snapshot applications: render as raw
 * key/value (previous behavior). The schema version + capture time is
 * surfaced in a small caption so the reviewer knows which labels they
 * are looking at.
 */
function AnswersPanel({ app }: { app: AdminApplication }) {
  const answers = app.opportunityAnswers || {};
  const snapshot = app.formSchemaSnapshot;
  const snapshotFields = snapshot?.fields || [];
  const snapshotById = new Map(snapshotFields.map((f) => [f.id, f]));

  // Render every snapshot field (even when the applicant didn't answer
  // it — "—" is a signal that the question was shown but skipped).
  // Also render any unexpected keys from answers that aren't in the
  // snapshot (defensive — shouldn't happen but surfaces drift).
  const unknownKeys = Object.keys(answers).filter((k) => !snapshotById.has(k));

  function labelFor(field: AdminFormField): string {
    return field.i18n?.en?.label || field.i18nLabelKey || field.id;
  }
  function optionLabelFor(field: AdminFormField, value: unknown): string {
    if (field.type === 'select') {
      const opt = (field.options || []).find((o) => o.value === String(value));
      return opt?.i18n?.en?.label || String(value);
    }
    if (field.type === 'checkbox') {
      return value === true || value === 'true' ? 'Yes' : 'No';
    }
    return String(value);
  }

  return (
    <div className="mt-2">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-1">
        <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Opportunity answers</div>
        {snapshot?.capturedAt ? (
          <div className="text-[11px] text-slate italic">
            Rendered using the schema snapshot captured {snapshot.capturedAt.slice(0, 10)}
          </div>
        ) : (
          <div className="text-[11px] text-slate italic">Legacy application — no schema snapshot captured; raw keys shown.</div>
        )}
      </div>
      {snapshotFields.length > 0 ? (
        <dl className="text-[13px] grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1">
          {snapshotFields.map((field) => {
            const raw = answers[field.id];
            const empty = raw === undefined || raw === null || raw === '';
            return (
              <React.Fragment key={field.id}>
                <dt className="text-slate">{labelFor(field)}</dt>
                <dd className={`text-ink ${empty ? 'italic opacity-60' : ''}`}>
                  {empty ? '—' : optionLabelFor(field, raw)}
                </dd>
              </React.Fragment>
            );
          })}
          {unknownKeys.map((k) => (
            <React.Fragment key={`unknown-${k}`}>
              <dt className="text-slate" title="Not in the application's schema snapshot">
                {k} <span className="text-[10px] text-red">(orphan)</span>
              </dt>
              <dd className="text-ink">{String(answers[k])}</dd>
            </React.Fragment>
          ))}
        </dl>
      ) : (
        <dl className="text-[13px] grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1">
          {Object.entries(answers).map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className="text-slate">{k}</dt>
              <dd className="text-ink">{String(v)}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
    </div>
  );
}

function KV({ k, v, mono }: { k: string; v: string | undefined; mono?: boolean }) {
  return (
    <div className="flex gap-2 min-w-0">
      <span className="text-slate shrink-0">{k}:</span>
      <span className={`truncate ${mono ? 'font-mono text-[13px]' : ''}`}>{v || '—'}</span>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const tone =
    status === 'placement_confirmed' || status === 'service_in_progress' || status === 'completed'
      ? 'bg-[#E6F4EA] text-[#1F6F3F] border-[#1F6F3F]/20'
      : status === 'declined' || status === 'withdrawn' || status === 'waitlisted'
        ? 'bg-mist text-slate border-line'
        : 'bg-accent-tint text-navy border-accent/40';
  return (
    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${tone}`}>
      {status}
    </span>
  );
}
