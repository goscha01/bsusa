import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import { listPartners, patchPartner, type AdminPartner } from '../../lib/admin/client';

export default function AdminPartnersPage() {
  const authed = useAuthed();
  const [items, setItems] = useState<AdminPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editEmail, setEditEmail] = useState('');
  const [editName, setEditName] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<null | { kind: 'ok' | 'err'; text: string }>(null);

  async function reload() {
    try {
      const res = await listPartners(authed);
      setItems(res.items || []);
    } catch (err) {
      setError((err as { error?: string }).error || 'load_failed');
    }
  }

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await listPartners(authed);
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

  function beginEdit(p: AdminPartner) {
    setEditingId(p.pk);
    setEditEmail(p.primaryContactEmail || '');
    setEditName(p.primaryContactName || '');
    setFeedback(null);
  }

  async function saveEdit(id: string) {
    setSaving(true);
    setFeedback(null);
    try {
      await patchPartner(authed, id.slice('PARTNER#'.length), {
        primaryContactEmail: editEmail,
        primaryContactName: editName,
      });
      setFeedback({ kind: 'ok', text: 'Partner updated' });
      setEditingId(null);
      await reload();
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as { error?: string }).error || 'failed' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminLayout title="Partners">
      {loading ? (
        <p className="text-slate">Loading…</p>
      ) : error ? (
        <p className="text-red">Couldn't load partners ({error}).</p>
      ) : items.length === 0 ? (
        <p className="text-slate">No partners yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-slate">
            Phase-1 partner records support the primary contact email used
            for referrals. The full partner directory (public-facing
            profile, logo, service categories) ships in Phase 2.
          </p>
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
          <ul className="flex flex-col gap-3">
            {items.map((p) => (
              <li key={p.pk} className="bg-white border border-line rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-lg font-extrabold text-navy">{p.legalName}</h2>
                  <span className="text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-navy border border-line">
                    {p.partnershipStatus || 'unknown'}
                  </span>
                </div>
                {p.website && (
                  <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-[13px] text-navy underline decoration-red underline-offset-4">
                    {p.website}
                  </a>
                )}
                {editingId === p.pk ? (
                  <div className="flex flex-col gap-3 bg-mist p-3 rounded-lg">
                    <label className="flex flex-col gap-1">
                      <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Primary contact name</span>
                      <input className="input-field" value={editName} onChange={(e) => setEditName(e.target.value)} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[12px] uppercase tracking-wider font-bold text-slate/80">Primary contact email</span>
                      <input type="email" className="input-field" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
                    </label>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => saveEdit(p.pk)} disabled={saving} className="btn-primary disabled:opacity-60">
                        {saving ? <><Loader2 className="w-4 h-4 animate-spin" />Saving…</> : 'Save'}
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="btn-outline">
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1 text-[14px]">
                    <div>
                      <span className="text-slate">Contact: </span>
                      {p.primaryContactName || '—'}
                    </div>
                    <div>
                      <span className="text-slate">Email: </span>
                      <a href={`mailto:${p.primaryContactEmail}`} className="font-mono text-[13px]">
                        {p.primaryContactEmail || '—'}
                      </a>
                    </div>
                    <button type="button" onClick={() => beginEdit(p)} className="self-start text-[13px] text-navy underline mt-2">
                      Edit contact
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </AdminLayout>
  );
}
