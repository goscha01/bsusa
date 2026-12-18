import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Briefcase, Users as UsersIcon, Users2 } from 'lucide-react';
import AdminLayout from '../../components/admin/AdminLayout';
import { useAuthed } from '../../lib/admin/auth';
import {
  listApplications,
  listOpportunities,
  listPartners,
  type AdminApplication,
  type AdminOpportunityMeta,
  type AdminPartner,
} from '../../lib/admin/client';

export default function AdminOverviewPage() {
  const authed = useAuthed();
  const [opportunities, setOpportunities] = useState<AdminOpportunityMeta[]>([]);
  const [applications, setApplications] = useState<AdminApplication[]>([]);
  const [partners, setPartners] = useState<AdminPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const [o, a, p] = await Promise.all([
          listOpportunities(authed),
          listApplications(authed),
          listPartners(authed),
        ]);
        if (cancelled) return;
        setOpportunities(o.items || []);
        setApplications(a.items || []);
        // Filter down to META rows — listPartners now returns META + I18N rows for admin editing.
        setPartners(
          ((p.items || []) as Array<Record<string, unknown>>).filter(
            (it) => it.sk === 'META',
          ) as unknown as AdminPartner[],
        );
      } catch (err) {
        if (cancelled) return;
        setError((err as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authed]);

  const submitted = applications.filter((a) => a.currentStatus === 'submitted').length;
  const inProgress = applications.filter((a) =>
    ['under_review', 'referred_to_partner', 'assessment_scheduled', 'service_in_progress'].includes(a.currentStatus),
  ).length;
  const placed = applications.filter((a) => a.currentStatus === 'placement_confirmed').length;

  return (
    <AdminLayout title="Overview">
      {loading ? (
        <p className="text-slate">Loading…</p>
      ) : error ? (
        <p className="text-red">Couldn't load overview data ({error}).</p>
      ) : (
        <div className="flex flex-col gap-6">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Opportunities" value={opportunities.length} href="/admin/opportunities" icon={<Briefcase className="w-5 h-5 text-red" />} />
            <StatCard label="Applications" value={applications.length} href="/admin/applications" icon={<UsersIcon className="w-5 h-5 text-red" />} />
            <StatCard label="Partners" value={partners.length} href="/admin/partners" icon={<Users2 className="w-5 h-5 text-red" />} />
            <StatCard label="New submissions" value={submitted} href="/admin/applications?status=submitted" />
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <SummaryCard title="Pending review" count={submitted} description="Submitted — not yet triaged" />
            <SummaryCard title="In progress" count={inProgress} description="Under review, referred, scheduled, or receiving services" />
            <SummaryCard title="Confirmed placements" count={placed} description="Includes both self-service and pre-existing families" />
          </section>

          <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-3">
            <h2 className="text-lg font-extrabold text-navy">Quick links</h2>
            <ul className="flex flex-col gap-1.5 text-[14px]">
              <li>
                <Link href="/admin/applications?action=new" className="text-navy underline decoration-red underline-offset-4 hover:no-underline">
                  Record a new application (admin-entered)
                </Link>
              </li>
              <li>
                <Link href="/admin/applications?status=submitted" className="text-navy underline decoration-red underline-offset-4 hover:no-underline">
                  Review new submissions ({submitted})
                </Link>
              </li>
              <li>
                <Link href="/admin/audit" className="text-navy underline decoration-red underline-offset-4 hover:no-underline">
                  Admin audit log
                </Link>
              </li>
            </ul>
          </section>
        </div>
      )}
    </AdminLayout>
  );
}

function StatCard({ label, value, href, icon }: { label: string; value: number; href: string; icon?: React.ReactNode }) {
  return (
    <Link href={href} className="bg-white border border-line rounded-2xl p-4 flex items-center gap-3 hover:border-navy transition-colors">
      {icon}
      <div className="flex flex-col">
        <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">{label}</div>
        <div className="text-[28px] font-extrabold text-navy leading-none">{value}</div>
      </div>
    </Link>
  );
}

function SummaryCard({ title, count, description }: { title: string; count: number; description: string }) {
  return (
    <div className="bg-white border border-line rounded-2xl p-5 flex flex-col gap-1">
      <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">{title}</div>
      <div className="text-[32px] font-extrabold text-navy leading-none">{count}</div>
      <div className="text-[13px] text-slate mt-1">{description}</div>
    </div>
  );
}
