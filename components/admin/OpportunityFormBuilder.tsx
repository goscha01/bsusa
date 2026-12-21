import React, { useEffect, useMemo, useState } from 'react';
import {
  Loader2, Plus, Trash2, ChevronUp, ChevronDown, AlertCircle, CheckCircle2,
  Settings2, Eye, Languages,
} from 'lucide-react';
import { useAuthed } from '../../lib/admin/auth';
import {
  getOpportunityForm,
  patchOpportunityForm,
  type AdminFormField,
  type AdminFormFieldOption,
  type AdminFormFieldType,
} from '../../lib/admin/client';
import FormPreviewModal from './FormPreviewModal';

const LOCALES = ['en', 'ru', 'es'] as const;
type Locale = (typeof LOCALES)[number];

const TYPE_OPTIONS: Array<{ value: AdminFormFieldType; label: string; hint: string }> = [
  { value: 'shortText', label: 'Short text', hint: 'Single line of text' },
  { value: 'longText', label: 'Long text', hint: 'Multi-line textarea' },
  { value: 'number', label: 'Number', hint: 'Integer or decimal, optional min/max' },
  { value: 'email', label: 'Email', hint: 'Validated email address' },
  { value: 'phone', label: 'Phone', hint: '7–20 characters (digits + punctuation)' },
  { value: 'date', label: 'Date', hint: 'YYYY-MM-DD date picker' },
  { value: 'select', label: 'Dropdown', hint: 'One of a list of options you define' },
  { value: 'checkbox', label: 'Checkbox', hint: 'Single yes/no toggle' },
];

const TYPE_LABEL: Record<AdminFormFieldType, string> = Object.fromEntries(
  TYPE_OPTIONS.map((t) => [t.value, t.label]),
) as Record<AdminFormFieldType, string>;

// Auto-generate a stable field id. Strategy: slug the EN label if one
// exists, else fall back to `fieldN`. Enforces the FIELD_ID_RE on the
// backend side ([a-zA-Z_][a-zA-Z0-9_]{0,39}).
function autoFieldId(desiredLabel: string, existing: Set<string>): string {
  const slug = (desiredLabel || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, '_$1')
    .slice(0, 40);
  const candidate = slug || '';
  let base = candidate;
  if (!base) {
    let i = 1;
    while (existing.has(`field${i}`)) i += 1;
    return `field${i}`;
  }
  if (!existing.has(base)) return base;
  let n = 2;
  while (existing.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

function defaultFieldOfType(type: AdminFormFieldType, existing: Set<string>): AdminFormField {
  const base: AdminFormField = {
    id: autoFieldId('', existing),
    type,
    required: false,
    i18n: { en: { label: '' } },
  };
  if (type === 'shortText') base.maxLength = 120;
  if (type === 'longText') base.maxLength = 1000;
  if (type === 'select') base.options = [{ value: 'option_1', i18n: { en: { label: 'Option 1' } } }];
  return base;
}

function isFieldLabelComplete(f: AdminFormField, loc: Locale): boolean {
  return !!f.i18n?.[loc]?.label?.trim();
}

function fieldDisplayLabel(f: AdminFormField): string {
  return (
    f.i18n?.en?.label?.trim() ||
    f.i18n?.ru?.label?.trim() ||
    f.i18n?.es?.label?.trim() ||
    f.id
  );
}

function fieldsEqual(a: AdminFormField[], b: AdminFormField[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Opportunity application-form schema editor.
 *
 * UX principles (PR-D3-UX refinement):
 *  - Field cards are COLLAPSED by default; the admin expands one at a
 *    time to edit it. Avoids a "wall of inputs" when the schema grows.
 *  - Field IDs are auto-generated from the EN label. The raw ID is
 *    hidden under an "Advanced" disclosure inside each expanded card.
 *    Renaming the label does NOT rename the ID — preserves historical
 *    application data (spec §1).
 *  - The locale tabs show a dot per locale that has incomplete labels.
 *    Auto-translation is NOT wired (no translation infra approved) —
 *    operators type RU/ES manually; the UI just surfaces what's missing.
 *  - Per-field conditional visibility ("Show only when…") — a dropdown
 *    picker over prior select/checkbox fields; the public form hides
 *    the field + skips its required check when the condition isn't met.
 *    Backend sanitizer rejects cycles + invalid references.
 *  - Dirty state is tracked; a "Preview form" button opens the real
 *    public form rendered with current unsaved state; a save button
 *    hits the backend; an unsaved-changes badge + beforeunload warning
 *    protect against accidental loss.
 */
export default function OpportunityFormBuilder({ slug }: { slug: string }) {
  const authed = useAuthed();
  const [fields, setFields] = useState<AdminFormField[]>([]);
  const [initialFields, setInitialFields] = useState<AdminFormField[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [activeLoc, setActiveLoc] = useState<Locale>('en');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (!authed.getIdToken()) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getOpportunityForm(authed, slug);
        if (!cancelled) {
          const loaded = res.fields || [];
          setFields(loaded);
          setInitialFields(JSON.parse(JSON.stringify(loaded)));
        }
      } catch (e) {
        if (!cancelled) setLoadError((e as { error?: string }).error || 'load_failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [authed, slug]);

  const dirty = useMemo(() => !fieldsEqual(fields, initialFields), [fields, initialFields]);

  // beforeunload warning when there are unsaved changes.
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = ''; // required by Chrome
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Which locales are "incomplete" for any field with a non-empty EN
  // label (EN is the source — if EN is empty, we don't warn about
  // missing RU/ES yet). Used for the dot indicator on the locale tabs.
  const localesMissing: Record<Locale, boolean> = {
    en: fields.some((f) => !isFieldLabelComplete(f, 'en')),
    ru: fields.some((f) => isFieldLabelComplete(f, 'en') && !isFieldLabelComplete(f, 'ru')),
    es: fields.some((f) => isFieldLabelComplete(f, 'en') && !isFieldLabelComplete(f, 'es')),
  };

  function addField(type: AdminFormFieldType) {
    const existing = new Set(fields.map((f) => f.id));
    const next = defaultFieldOfType(type, existing);
    setFields((prev) => [...prev, next]);
    setExpandedIdx(fields.length); // open the new field for editing
  }

  function removeField(idx: number) {
    // When removing, also strip any showIf references TO this field.
    const removedId = fields[idx]?.id;
    setFields((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((f) => (f.showIf?.fieldId === removedId ? { ...f, showIf: undefined } : f)),
    );
    if (expandedIdx === idx) setExpandedIdx(null);
  }

  function moveField(idx: number, delta: -1 | 1) {
    setFields((prev) => {
      const next = [...prev];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    if (expandedIdx === idx) setExpandedIdx(idx + delta);
    else if (expandedIdx === idx + delta) setExpandedIdx(idx);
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
    // Pre-save validation — surface structural issues before the round-trip.
    const seen = new Set<string>();
    for (const f of fields) {
      if (!f.id) { setFeedback({ kind: 'err', text: 'A field is missing an id. Reopen it + set a label.' }); return; }
      if (seen.has(f.id)) { setFeedback({ kind: 'err', text: `Duplicate field id "${f.id}". Give one of them a different id under Advanced.` }); return; }
      seen.add(f.id);
      if (!f.i18n?.en?.label?.trim()) {
        setFeedback({ kind: 'err', text: `Field "${fieldDisplayLabel(f)}" is missing an English label. English is required (other locales fall back to it).` });
        return;
      }
      if (f.type === 'select' && (!f.options || f.options.length === 0)) {
        setFeedback({ kind: 'err', text: `Dropdown "${fieldDisplayLabel(f)}" has no options. Add at least one.` });
        return;
      }
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await patchOpportunityForm(authed, slug, fields);
      setFields(res.fields);
      setInitialFields(JSON.parse(JSON.stringify(res.fields)));
      if (res.droppedCount > 0) {
        setFeedback({
          kind: 'err',
          text: `Saved — but ${res.droppedCount} field(s) were silently dropped by the backend (likely an invalid conditional reference). Reload to see the live schema.`,
        });
      } else {
        setFeedback({ kind: 'ok', text: 'Form saved. The public application form picks up the changes on next page load — no site rebuild needed.' });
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
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-navy inline-flex items-center gap-2">
            Application form
            {dirty && (
              <span className="text-[11px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40">
                Unsaved changes
              </span>
            )}
          </h2>
          <p className="text-[12px] text-slate mt-1">
            Custom questions asked in addition to the standard applicant contact information block (shown below). Changes propagate to the public form on next page load; no site rebuild needed.
          </p>
        </div>
        <div className="flex gap-1 text-[12px] font-semibold border border-line rounded-full p-1">
          {LOCALES.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setActiveLoc(l)}
              className={`relative px-3 py-1 rounded-full inline-flex items-center gap-1.5 ${activeLoc === l ? 'bg-navy text-white' : 'text-navy'}`}
              title={localesMissing[l] ? `${l.toUpperCase()} has missing translations` : `Edit ${l.toUpperCase()} labels`}
            >
              {l.toUpperCase()}
              {localesMissing[l] && <span className={`w-1.5 h-1.5 rounded-full ${activeLoc === l ? 'bg-white' : 'bg-red'}`} aria-label="missing translations" />}
            </button>
          ))}
        </div>
      </div>

      {/* Standard applicant fields — informational summary. Spec §3. */}
      <StandardFieldsSummary />

      {fields.length === 0 && (
        <p className="text-slate text-[13px] italic">No custom questions yet. Applicants only fill the standard contact + consent block above.</p>
      )}

      <ol className="flex flex-col gap-2">
        {fields.map((f, idx) => {
          const expanded = expandedIdx === idx;
          return (
            <li key={`${f.id}-${idx}`} className="border border-line rounded-xl bg-white overflow-hidden">
              <div className="flex items-center gap-3 px-4 py-3 hover:bg-mist cursor-pointer" onClick={() => setExpandedIdx(expanded ? null : idx)}>
                <div className="flex-1 min-w-0 flex items-center gap-3 flex-wrap">
                  <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">#{idx + 1}</span>
                  <span className="font-semibold text-navy truncate">{fieldDisplayLabel(f)}</span>
                  <span className="text-[11px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-navy border border-line">{TYPE_LABEL[f.type] || f.type}</span>
                  {f.required && <span className="text-[11px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-[#fdecec] text-red border border-red/30">required</span>}
                  {f.showIf && <span className="text-[11px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-accent-tint text-navy border border-accent/40">conditional</span>}
                  {LOCALES.some((l) => isFieldLabelComplete(f, 'en') && !isFieldLabelComplete(f, l)) && (
                    <span className="text-[11px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-mist text-slate border border-line inline-flex items-center gap-1"><Languages className="w-3 h-3" /> missing translation</span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button type="button" onClick={() => moveField(idx, -1)} disabled={idx === 0} className="p-1.5 text-slate hover:text-navy disabled:opacity-30" aria-label="Move up"><ChevronUp className="w-4 h-4" /></button>
                  <button type="button" onClick={() => moveField(idx, 1)} disabled={idx === fields.length - 1} className="p-1.5 text-slate hover:text-navy disabled:opacity-30" aria-label="Move down"><ChevronDown className="w-4 h-4" /></button>
                  <button type="button" onClick={() => removeField(idx)} className="p-1.5 text-red hover:bg-[#fdecec] rounded" aria-label="Remove field"><Trash2 className="w-4 h-4" /></button>
                  <button type="button" onClick={() => setExpandedIdx(expanded ? null : idx)} className="p-1.5 text-slate hover:text-navy" aria-label={expanded ? 'Collapse' : 'Edit'}>
                    {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {expanded && (
                <div className="border-t border-line bg-mist/40 px-4 py-4 flex flex-col gap-4">
                  <FieldEditor
                    field={f}
                    idx={idx}
                    allFields={fields}
                    activeLoc={activeLoc}
                    updateField={updateField}
                    updateFieldI18n={updateFieldI18n}
                    updateOption={updateOption}
                    updateOptionI18n={updateOptionI18n}
                    addOption={addOption}
                    removeOption={removeOption}
                  />
                </div>
              )}
            </li>
          );
        })}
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

      <div className="flex gap-2 items-center flex-wrap">
        <button type="button" onClick={save} disabled={saving} className="btn-primary disabled:opacity-60 inline-flex items-center gap-2">
          {saving ? (<><Loader2 className="w-4 h-4 animate-spin" />Saving…</>) : 'Save form'}
        </button>
        <button type="button" onClick={() => setShowPreview(true)} className="btn-outline inline-flex items-center gap-2">
          <Eye className="w-4 h-4" /> Preview form
        </button>
        {dirty && <span className="text-[12px] text-slate italic">Unsaved changes will not persist until you click Save.</span>}
      </div>

      {showPreview && (
        <FormPreviewModal slug={slug} fields={fields} onClose={() => setShowPreview(false)} />
      )}
    </section>
  );
}

// ────────────────────── Field editor (expanded card body) ──────────────

function FieldEditor({
  field: f,
  idx,
  allFields,
  activeLoc,
  updateField,
  updateFieldI18n,
  updateOption,
  updateOptionI18n,
  addOption,
  removeOption,
}: {
  field: AdminFormField;
  idx: number;
  allFields: AdminFormField[];
  activeLoc: Locale;
  updateField: (idx: number, patch: Partial<AdminFormField>) => void;
  updateFieldI18n: (idx: number, loc: Locale, patch: Partial<{ label: string; placeholder: string; help: string }>) => void;
  updateOption: (idx: number, optIdx: number, patch: Partial<AdminFormFieldOption>) => void;
  updateOptionI18n: (idx: number, optIdx: number, loc: Locale, label: string) => void;
  addOption: (idx: number) => void;
  removeOption: (idx: number, optIdx: number) => void;
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showConditional, setShowConditional] = useState(!!f.showIf);

  // Candidate "condition target" fields: select or checkbox, excluding
  // self (prevents trivial cycles; backend also enforces).
  const conditionTargets = allFields.filter((x) => x.id !== f.id && (x.type === 'select' || x.type === 'checkbox'));
  const target = conditionTargets.find((t) => t.id === f.showIf?.fieldId);

  return (
    <>
      {/* Required + type-specific constraints */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="inline-flex items-center gap-2 text-[14px]">
          <input
            type="checkbox"
            checked={f.required}
            onChange={(e) => updateField(idx, { required: e.target.checked })}
            className="w-4 h-4 accent-red"
          />
          <span>Required</span>
        </label>
        {(f.type === 'shortText' || f.type === 'longText') && (
          <label className="flex flex-col gap-1">
            <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Max length</span>
            <input type="number" min={1} max={5000} value={f.maxLength ?? ''} onChange={(e) => updateField(idx, { maxLength: Number(e.target.value) || undefined })} className="input-field max-w-[160px]" />
          </label>
        )}
        {f.type === 'number' && (
          <>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Min</span>
              <input type="number" value={f.min ?? ''} onChange={(e) => updateField(idx, { min: e.target.value === '' ? undefined : Number(e.target.value) })} className="input-field max-w-[160px]" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Max</span>
              <input type="number" value={f.max ?? ''} onChange={(e) => updateField(idx, { max: e.target.value === '' ? undefined : Number(e.target.value) })} className="input-field max-w-[160px]" />
            </label>
          </>
        )}
      </div>

      {/* Localized labels for the active locale */}
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80 inline-flex items-center gap-2">
          {activeLoc.toUpperCase()} labels
          {activeLoc !== 'en' && !f.i18n?.[activeLoc]?.label && f.i18n?.en?.label && (
            <span className="text-red font-normal normal-case">(missing — falls back to EN on the public form)</span>
          )}
        </div>
        <input type="text" placeholder={activeLoc === 'en' ? 'Field label — required' : 'Translated label (optional; falls back to EN)'} value={f.i18n?.[activeLoc]?.label || ''} onChange={(e) => updateFieldI18n(idx, activeLoc, { label: e.target.value })} className="input-field" />
        <input type="text" placeholder="Placeholder (optional)" value={f.i18n?.[activeLoc]?.placeholder || ''} onChange={(e) => updateFieldI18n(idx, activeLoc, { placeholder: e.target.value })} className="input-field text-[13px]" />
        <input type="text" placeholder="Help text shown under the input (optional)" value={f.i18n?.[activeLoc]?.help || ''} onChange={(e) => updateFieldI18n(idx, activeLoc, { help: e.target.value })} className="input-field text-[13px]" />
      </div>

      {/* Dropdown options */}
      {f.type === 'select' && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <div className="flex items-center justify-between">
            <div className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Options ({activeLoc.toUpperCase()} labels)</div>
            <button type="button" onClick={() => addOption(idx)} className="text-[12px] font-bold text-navy inline-flex items-center gap-1 hover:text-red">
              <Plus className="w-3.5 h-3.5" /> Add option
            </button>
          </div>
          {(f.options || []).length === 0 && (
            <p className="text-[12px] text-red">A dropdown must have at least one option.</p>
          )}
          {(f.options || []).map((opt, optIdx) => (
            <div key={`${opt.value}-${optIdx}`} className="grid grid-cols-[1fr_auto] md:grid-cols-[180px_1fr_auto] gap-2 items-center">
              <input type="text" value={opt.value} onChange={(e) => updateOption(idx, optIdx, { value: e.target.value })} className="input-field font-mono text-[12px]" placeholder="internal id" />
              <input type="text" value={opt.i18n?.[activeLoc]?.label || ''} onChange={(e) => updateOptionI18n(idx, optIdx, activeLoc, e.target.value)} className="input-field text-[13px]" placeholder={`${activeLoc.toUpperCase()} label shown to applicants`} />
              <button type="button" onClick={() => removeOption(idx, optIdx)} className="p-1.5 text-red hover:bg-[#fdecec] rounded" aria-label="Remove option"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <p className="text-[11px] text-slate/80">The internal id is the value stored with every application and SHOULD NOT change once applicants have submitted answers.</p>
        </div>
      )}

      {/* Conditional visibility */}
      <div className="border-t border-line pt-3">
        <button type="button" onClick={() => setShowConditional((v) => !v)} className="text-[12px] font-bold text-navy inline-flex items-center gap-1 hover:text-red">
          <Settings2 className="w-3.5 h-3.5" /> {f.showIf ? 'Edit visibility condition' : 'Show this field only under a condition…'}
          {showConditional ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        {showConditional && (
          <div className="mt-2 flex flex-col gap-2 bg-mist rounded-lg p-3">
            {conditionTargets.length === 0 ? (
              <p className="text-[12px] text-slate">Add at least one <strong>dropdown</strong> or <strong>checkbox</strong> field before this one to use it as a condition source.</p>
            ) : (
              <>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Only show this field when…</span>
                  <select
                    value={f.showIf?.fieldId || ''}
                    onChange={(e) => {
                      const fid = e.target.value;
                      if (!fid) { updateField(idx, { showIf: undefined }); return; }
                      const t = conditionTargets.find((x) => x.id === fid);
                      const defaultEq = t?.type === 'checkbox' ? true : (t?.options?.[0]?.value ?? '');
                      updateField(idx, { showIf: { fieldId: fid, equals: defaultEq } });
                    }}
                    className="input-field"
                  >
                    <option value="">Always shown</option>
                    {conditionTargets.map((t) => (
                      <option key={t.id} value={t.id}>{fieldDisplayLabel(t)} ({TYPE_LABEL[t.type]})</option>
                    ))}
                  </select>
                </label>
                {f.showIf && target && (
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">equals</span>
                    {target.type === 'checkbox' ? (
                      <select
                        value={String(f.showIf.equals)}
                        onChange={(e) => updateField(idx, { showIf: { ...f.showIf!, equals: e.target.value === 'true' } })}
                        className="input-field"
                      >
                        <option value="true">Checked</option>
                        <option value="false">Unchecked</option>
                      </select>
                    ) : (
                      <select
                        value={String(f.showIf.equals)}
                        onChange={(e) => updateField(idx, { showIf: { ...f.showIf!, equals: e.target.value } })}
                        className="input-field"
                      >
                        {(target.options || []).map((o) => (
                          <option key={o.value} value={o.value}>{o.i18n?.en?.label || o.value}</option>
                        ))}
                      </select>
                    )}
                  </label>
                )}
                {f.showIf && (
                  <button type="button" onClick={() => updateField(idx, { showIf: undefined })} className="self-start text-[12px] text-red underline">
                    Remove condition
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Advanced disclosure — raw field id */}
      <div className="border-t border-line pt-3">
        <button type="button" onClick={() => setShowAdvanced((v) => !v)} className="text-[12px] font-bold text-navy inline-flex items-center gap-1 hover:text-red">
          <Settings2 className="w-3.5 h-3.5" /> Advanced
          {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        {showAdvanced && (
          <div className="mt-2 bg-mist rounded-lg p-3 flex flex-col gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] uppercase tracking-wider font-bold text-slate/80">Internal id (machine key)</span>
              <input type="text" value={f.id} onChange={(e) => updateField(idx, { id: e.target.value })} className="input-field font-mono text-[13px]" pattern="[a-zA-Z_][a-zA-Z0-9_]*" />
              <p className="text-[11px] text-slate/80">
                Auto-generated from the label when you first add a field. <strong>Do not rename once applications exist</strong> — the id is how we look up past answers. Renaming creates a new field; the old answers stay readable under the old id.
              </p>
            </label>
          </div>
        )}
      </div>
    </>
  );
}

// ────────────────────── Standard-fields summary (spec §3) ──────────────

function StandardFieldsSummary() {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-mist border border-line rounded-xl px-4 py-3">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between gap-2 text-left">
        <div>
          <div className="text-sm font-extrabold text-navy">Applicant contact information</div>
          <div className="text-[12px] text-slate">Standard fields included in every application — not editable here.</div>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-slate" /> : <ChevronDown className="w-4 h-4 text-slate" />}
      </button>
      {open && (
        <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-[13px] text-slate">
          <li>• Applicant first + last name <span className="text-[11px] text-slate/80">(required)</span></li>
          <li>• Email address <span className="text-[11px] text-slate/80">(required, validated)</span></li>
          <li>• Phone <span className="text-[11px] text-slate/80">(optional)</span></li>
          <li>• Preferred language <span className="text-[11px] text-slate/80">(EN / RU / ES)</span></li>
          <li>• County + ZIP <span className="text-[11px] text-slate/80">(optional)</span></li>
          <li>• Privacy + contact consents <span className="text-[11px] text-slate/80">(required)</span></li>
          <li>• Opportunity-specific consent to share with provider <span className="text-[11px] text-slate/80">(required)</span></li>
        </ul>
      )}
    </div>
  );
}
