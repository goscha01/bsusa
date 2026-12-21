import React, { useState } from 'react';
import { X, Eye } from 'lucide-react';
import OpportunityApplicationForm from '../OpportunityApplicationForm';
import {
  type OpportunityLiveState,
  type OpportunityFormSchema,
} from '../../lib/opportunities-client';
import type { AdminFormField } from '../../lib/admin/client';
import type { Locale } from '../../lib/i18n';

const LOCALES: Locale[] = ['en', 'ru', 'es'];

/**
 * Admin-only preview of the public application form.
 *
 * Reuses the real `OpportunityApplicationForm` + `DynamicField` renderer
 * so the preview can never diverge from what applicants see (spec §7).
 * The unsaved-schema from the builder is passed verbatim as the `form`
 * prop; a synthetic `live` state is passed so the gate always allows
 * rendering. `previewMode={true}` short-circuits the actual submit;
 * `previewLocale` swaps the dictionary without touching the router.
 */
export default function FormPreviewModal({
  slug,
  fields,
  onClose,
}: {
  slug: string;
  fields: AdminFormField[];
  onClose: () => void;
}) {
  const [locale, setLocale] = useState<Locale>('en');

  const syntheticLive: OpportunityLiveState = {
    slug,
    status: 'open',
    category: 'other',
    providerId: 'preview',
    providerWebsite: '',
    serviceLocation: '',
    countiesServed: [],
    languagesAvailable: ['en', 'ru', 'es'],
    cost: 'free',
    capacityType: 'unlimited',
    capacityMin: null,
    capacityMax: null,
    confirmedPlacements: 0,
    remainingAvailability: null,
    serviceStart: null,
    serviceEnd: null,
    applicationDeadline: null,
  };

  const syntheticForm: OpportunityFormSchema = {
    fields: fields as unknown as OpportunityFormSchema['fields'],
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-stretch justify-center p-0 md:p-6" role="dialog" aria-modal="true" aria-label="Form preview">
      <div className="bg-white md:rounded-2xl w-full max-w-[920px] flex flex-col max-h-full md:max-h-[90vh] overflow-hidden">
        <header className="bg-navy text-white flex items-center justify-between px-6 py-3 shrink-0">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4" />
            <span className="font-bold text-sm">Preview — this is exactly how the public form will render</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex gap-1 text-[12px] font-semibold bg-white/10 rounded-full p-1">
              {LOCALES.map((l) => (
                <button key={l} type="button" onClick={() => setLocale(l)} className={`px-3 py-1 rounded-full ${locale === l ? 'bg-white text-navy' : 'text-white hover:bg-white/10'}`}>
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
            <button type="button" onClick={onClose} className="p-1.5 hover:bg-white/10 rounded" aria-label="Close preview"><X className="w-5 h-5" /></button>
          </div>
        </header>

        <div className="bg-accent-tint px-6 py-2 text-[12px] text-navy border-b border-accent/40 shrink-0">
          <strong>Preview mode.</strong> No application record will be created. Nothing is submitted, stored, or emailed. Unsaved schema changes are reflected live.
        </div>

        <div className="overflow-y-auto p-6 bg-mist">
          <OpportunityApplicationForm
            slug={slug}
            live={syntheticLive}
            liveError={null}
            providerDisplayName="(Preview provider)"
            form={syntheticForm}
            previewMode
            previewLocale={locale}
          />
        </div>
      </div>
    </div>
  );
}
