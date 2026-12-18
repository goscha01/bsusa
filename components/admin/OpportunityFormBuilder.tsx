import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2, ChevronUp, ChevronDown, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuthed } from '../../lib/admin/auth';
import {
  getOpportunityForm,
  patchOpportunityForm,
  type AdminFormField,
  type AdminFormFieldOption,
  type AdminFormFieldType,
} from '../../lib/admin/client';

const LOCALES = ['en', 'ru', 'es'] as const;
type Locale = (typeof LOCALES)[number];

const TYPE_OPTIONS: Array<{ value: AdminFormFieldType; label: string; hint: string }> = [
  { value: 'shortText', label: 'Short text', hint: 'single line, max length cap' },
  { value: 'longText', label: 'Long text', hint: 'multi-line textarea, max length cap' },
  { value: 'number', label: 'Number', hint: 'integer / decimal, optional min + max' },
  { value: 'email', label: 'Email', hint: 'validated email address' },
  { value: 'phone', label: 'Phone', hint: 'digits + punctuation, 7–20 chars' },
  { value: 'date', label: 'Date', hint: 'YYYY-MM-DD picker' },
  { value: 'select', label: 'Dropdown', hint: 'one of a set of options you define' },
  { value: 'checkbox', label: 'Checkbox', hint: 'single boolean' },
];

function defaultFieldOfType(type: AdminFormFieldType, existingIds: Set<string>): AdminFormField {
  let i = 1;
  let id = `field${i}`;
  while (existingIds.has(id)) {
    i += 1;
    id = `field${i}`;
  }
  const base: AdminFormField = { id, type, required: false };
  if (type === 'shortText' || type === 'longText') base.maxLength = type === 'longText' ? 1000 : 120;
  if (type === 'select') base.options = [{ value: 'option_1', i18n: { en: { label: 'Option 1' } } }];
  base.i18n = { en: { label: '' } };
  return base;
}

/**
 * Opportunity application-form schema editor. Edits the FORM DDB row
 * directly through the admin API — not through the main opportunity
 * save button, so operators can tweak questions without re-saving the
 * meta + i18n body each time.
 *
 * Changes propagate to the public application form on page load (the
 * form schema is fetched from the public GET endpoint at mount time;
 * no rebuild required).
 */
export default function OpportunityFormBuilder({ slug }: { slug: string }) {
  const authed = useAuthed();
  const [fields, setFields] = useState<AdminFormField[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [activeLoc, setActiveLoc] = useState<Locale>('en');

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getOpportunityForm(authed, slug);
        if (!cancelled) setFields(res.fields || []);
      } catch (e) {
        if (!cancelled) setLoadError((e as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [authed, slug]);

  function addField(type: AdminFormFieldType) {
    const existingIds = new Set(fields.map((f) => f.id));
    setFields((prev) => [...prev, defaultFieldOfType(type, existingIds)]);
  }

  function removeField(idx: number) {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  }

  function moveField(idx: number, delta: -1 | 1) {
    setFields((prev) => {
      const next = [...prev];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  }

  function updateField(idx: number, patch: Partial<AdminFormField>) {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  }

  function updateFieldI18n(idx: number, loc: Locale, patch: Partial<{ label: string; placeholder: string; help: string }>) {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const i18n = { ...(f.i18n || {}) };
        i18n[loc] = { ...(i18n[loc] || {}), ...patch };
        return { ...f, i18n };
      }),
    );
  }

  function updateOption(idx: number, optIdx: number, patch: Partial<AdminFormFieldOption>) {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const options = (f.options || []).map((o, j) => (j === optIdx ? { ...o, ...patch } : o));
        return { ...f, options };
      }),
    );
  }

  function updateOptionI18n(idx: number, optIdx: number, loc: Locale, label: string) {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const options = (f.options || []).map((o, j) => {
          if (j !== optIdx) return o;
          const i18n = { ...(o.i18n || {}) };
          i18n[loc] = { ...(i18n[loc] || {}), label };
          return { ...o, i18n };
        });
        return { ...f, options };
      }),
    );
  }

  function addOption(idx: number) {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const options = [...(f.options || [])];
        let n = options.length + 1;
        let value = `option_${n}`;
        while (options.some((o) => o.value === value)) {
          n += 1;
          value = `option_${n}`;
        }
        options.push({ value, i18n: { en: { label: `Option ${n}` } } });
        return { ...f, options };
      }),
    );
  }

  function removeOption(idx: number, optIdx: number) {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const options = (f.options || []).filter((_, j) => j !== optIdx);
        return { ...f, options };
      }),
    );
  }

  async function save() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await patchOpportunityForm(authed, slug, fields);
      setFields(res.fields);
      if (res.droppedCount > 0) {
        setFeedback({
          kind: 'err',
          text: `Saved — but ${res.droppedCount} field(s) were dropped because they were invalid (missing id, duplicate id, unsupported type, or select without options). The form shown above is what's live.`,
        });
      } else {
        setFeedback({ kind: 'ok', text: 'Form saved. Public application reflects this on next page load.' });
      }
    } catch (e) {
      setFeedback({ kind: 'err', text: `Save failed: ${(e as { error?: string }).error || 'unknown'}` });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <section className="bg-white border border-line rounded-2xl p-6"><p className="text-slate text-sm">Loading form…</p></section>;
  if (loadError) return <section className="bg-white border border-line rounded-2xl p-6"><p className="text-red text-sm">Couldn&apos;t load form schema ({loadError}).</p></section>;

  return (
    <section className="bg-white border border-line rounded-2xl p-6 flex flex-col gap-4">
      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-navy">Application form</h2>
          <p className="text-[12px] text-slate mt-1">
            Questions asked in addition to the standard parent-contact block. Changes propagate to the public form on next page load; no rebuild needed.
          </p>
        </div>
        <div className="flex gap-1 text-[12px] font-semibold border border-line rounded-full p-1">
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setActiveLoc(l)}
              className={`px-3 py-1 rounded-full ${activeLoc === l ? 'bg-navy text-white' : 'text-navy'}`}
            >
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {fields.length === 0 && (
        <p className="text-slate text-[13px] italic">No custom questions. Applicants only fill the standard contact + consent block.</p>
      )}

      <ol className="flex flex-col gap-3">
        {fields.map((f, idx) => (
          <li key={`${f.id}-${idx}`} className="border border-line rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">#{idx + 1}</span>
                <span className="text-[11px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-navy border border-line">
                  {f.type}
                </span>
                {f.required && <span className="text-[11px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-[#fdecec] text-red border border-red/30">required</span>}
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => moveField(idx, -1)} disabled={idx === 0} className="p-1.5 text-slate hover:text-navy disabled:opacity-30" aria-label="Move up"><ChevronUp className="w-4 h-4" /></button>
                <button type="button" onClick={() => moveField(idx, 1)} disabled={idx === fields.length - 1} className="p-1.5 text-slate hover:text-navy disabled:opacity-30" aria-label="Move down"><ChevronDown className="w-4 h-4" /></button>
                <button type="button" onClick={() => removeField(idx)} className="p-1.5 text-red hover:bg-[#fdecec] rounded" aria-label="Remove field"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Field id (machine key)</span>
                <input
                  type="text"
                  value={f.id}
                  onChange={(e) => updateField(idx, { id: e.target.value })}
                  className="input-field font-mono text-[13px]"
                  pattern="[a-zA-Z_][a-zA-Z0-9_]*"
                />
              </label>
              <label className="flex items-center gap-2 pt-5">
                <input
                  type="checkbox"
                  checked={f.required}
                  onChange={(e) => updateField(idx, { required: e.target.checked })}
                  className="w-4 h-4 accent-red"
                />
                <span className="text-[13px] text-ink">Required</span>
              </label>
              {(f.type === 'shortText' || f.type === 'longText') && (
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Max length</span>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={f.maxLength ?? ''}
                    onChange={(e) => updateField(idx, { maxLength: Number(e.target.value) || undefined })}
                    className="input-field"
                  />
                </label>
              )}
              {f.type === 'number' && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Min</span>
                    <input
                      type="number"
                      value={f.min ?? ''}
                      onChange={(e) => updateField(idx, { min: e.target.value === '' ? undefined : Number(e.target.value) })}
                      className="input-field"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Max</span>
                    <input
                      type="number"
                      value={f.max ?? ''}
                      onChange={(e) => updateField(idx, { max: e.target.value === '' ? undefined : Number(e.target.value) })}
                      className="input-field"
                    />
                  </label>
                </>
              )}
            </div>

            {/* Per-locale labels */}
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">
                {activeLoc.toUpperCase()} labels
              </div>
              <input
                type="text"
                placeholder="Field label (what the applicant sees)"
                value={f.i18n?.[activeLoc]?.label || ''}
                onChange={(e) => updateFieldI18n(idx, activeLoc, { label: e.target.value })}
                className="input-field"
              />
              <input
                type="text"
                placeholder="Placeholder (optional)"
                value={f.i18n?.[activeLoc]?.placeholder || ''}
                onChange={(e) => updateFieldI18n(idx, activeLoc, { placeholder: e.target.value })}
                className="input-field text-[13px]"
              />
              <input
                type="text"
                placeholder="Help text shown under the input (optional)"
                value={f.i18n?.[activeLoc]?.help || ''}
                onChange={(e) => updateFieldI18n(idx, activeLoc, { help: e.target.value })}
                className="input-field text-[13px]"
              />
            </div>

            {f.type === 'select' && (
              <div className="flex flex-col gap-2 border-t border-line pt-3">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Options</div>
                  <button type="button" onClick={() => addOption(idx)} className="text-[12px] font-bold text-navy inline-flex items-center gap-1 hover:text-red">
                    <Plus className="w-3.5 h-3.5" /> Add option
                  </button>
                </div>
                {(f.options || []).length === 0 && (
                  <p className="text-[12px] text-red">A dropdown must have at least one option or the save will drop this field.</p>
                )}
                {(f.options || []).map((opt, optIdx) => (
                  <div key={`${opt.value}-${optIdx}`} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                    <input
                      type="text"
                      value={opt.value}
                      onChange={(e) => updateOption(idx, optIdx, { value: e.target.value })}
                      className="input-field font-mono text-[12px]"
                      placeholder="value"
                    />
                    <input
                      type="text"
                      value={opt.i18n?.[activeLoc]?.label || ''}
                      onChange={(e) => updateOptionI18n(idx, optIdx, activeLoc, e.target.value)}
                      className="input-field text-[13px]"
                      placeholder={`${activeLoc.toUpperCase()} label`}
                    />
                    <button type="button" onClick={() => removeOption(idx, optIdx)} className="p-1.5 text-red hover:bg-[#fdecec] rounded" aria-label="Remove option"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>

      {/* Add-field palette */}
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Add a field</div>
        <div className="flex flex-wrap gap-2">
          {TYPE_OPTIONS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => addField(t.value)}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold px-3 py-1.5 border border-line rounded-full hover:border-navy hover:bg-mist"
              title={t.hint}
            >
              <Plus className="w-3.5 h-3.5" /> {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className={`rounded-lg px-3 py-2 text-[13px] flex items-start gap-2 ${
          feedback.kind === 'ok' ? 'bg-[#E6F4EA] text-[#1F6F3F] border border-[#1F6F3F]/20' : 'bg-[#fdecec] text-red border border-red/30'
        }`}>
          {feedback.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div>
        <button type="button" onClick={save} disabled={saving} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2">
          {saving ? (<><Loader2 className="w-4 h-4 animate-spin" />Saving…</>) : 'Save form'}
        </button>
      </div>
    </section>
  );
}
