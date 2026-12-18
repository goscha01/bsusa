import React, { useEffect, useState } from 'react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import { listAudit, type AuditEntry } from '../../lib/admin/client';

export default function AdminAuditPage() {
  const authed = useAuthed();
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await listAudit(authed);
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

  return (
    <AdminLayout title="Audit log">
      <p className="text-[13px] text-slate mb-4">
        Showing audit entries from today + yesterday. Every admin API call
        is logged with the actor's email hash, action, resource id, and
        outcome. Entries never contain applicant payloads. TTL: 365 days.
      </p>
      {loading ? (
        <p className="text-slate">Loading…</p>
      ) : error ? (
        <p className="text-red">Couldn't load audit ({error}).</p>
      ) : items.length === 0 ? (
        <p className="text-slate">No audit entries in the last 48 hours.</p>
      ) : (
        <div className="bg-white border border-line rounded-2xl overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-mist text-slate uppercase tracking-wider text-[11px]">
              <tr>
                <th className="text-left p-3">Time</th>
                <th className="text-left p-3">Actor (hash)</th>
                <th className="text-left p-3">Action</th>
                <th className="text-left p-3">Resource</th>
                <th className="text-left p-3">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {items.map((e, i) => (
                <tr key={`${e.pk}#${e.sk}`} className={i % 2 === 0 ? '' : 'bg-mist/40'}>
                  <td className="p-3 whitespace-nowrap font-mono">{e.sk?.slice(0, 19).replace('T', ' ')}</td>
                  <td className="p-3 font-mono text-slate">{e.actorEmailHash}</td>
                  <td className="p-3">{e.action}</td>
                  <td className="p-3 font-mono text-[12px]">
                    {e.resourceType}: {e.resourceId}
                  </td>
                  <td className="p-3">
                    <span
                      className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        e.outcome === 'success'
                          ? 'bg-[#E6F4EA] text-[#1F6F3F] border-[#1F6F3F]/20'
                          : 'bg-[#fdecec] text-red border-red/30'
                      }`}
                    >
                      {e.outcome}
                    </span>
                    {e.errorCode && <span className="ml-2 text-red text-[12px]">{e.errorCode}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminLayout>
  );
}
