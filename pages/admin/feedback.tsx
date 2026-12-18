import React from 'react';
import AdminLayout from '../../components/admin/AdminLayout';

export default function AdminFeedbackPage() {
  return (
    <AdminLayout title="Feedback">
      <div className="bg-white border border-line rounded-2xl p-8 flex flex-col gap-3 max-w-[520px]">
        <h2 className="text-lg font-extrabold text-navy">Coming in Phase 2</h2>
        <p className="text-[14px] text-slate leading-relaxed">
          Beneficiary feedback collection, review, and publication control
          ship in PR-F. Links to this page are scaffolded now so the
          navigation structure is stable across Phase 1 and Phase 2.
        </p>
      </div>
    </AdminLayout>
  );
}
