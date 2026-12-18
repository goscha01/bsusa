import React from 'react';
import AdminLayout from '../../components/admin/AdminLayout';

export default function AdminImpactPage() {
  return (
    <AdminLayout title="Impact">
      <div className="bg-white border border-line rounded-2xl p-8 flex flex-col gap-3 max-w-[520px]">
        <h2 className="text-lg font-extrabold text-navy">Coming in Phase 2</h2>
        <p className="text-[14px] text-slate leading-relaxed">
          Verified impact metrics (families served, successful referrals,
          placements) and success-story management ship in PR-G. Phase 1
          deliberately does not show impact numbers until there is
          real data to report.
        </p>
      </div>
    </AdminLayout>
  );
}
