/**
 * Regression tests for the PR-D3-UX form-schema improvements:
 *  - sanitizeFormSchema: id dedup, legacy i18nLabelKey preservation,
 *    showIf cycle + invalid-ref rejection, option enforcement
 *  - isFieldVisible: conditional evaluation across select / checkbox
 *  - validateAnswersAgainstSchema: required-skip for hidden fields,
 *    constraint checks when visible
 *
 * All pure functions — no AWS SDK required.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  sanitizeFormSchema,
  isFieldVisible,
  validateAnswersAgainstSchema,
  validateAnswerForField,
  FORM_FIELD_TYPES,
  sanitizeApplication,
} from '../lib/validate.mjs';

// ───────────────────────── sanitizeFormSchema ─────────────────────

test('sanitizeFormSchema: drops fields with invalid ids', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: '', type: 'shortText' },          // empty id — drop
      { id: '1starts-with-digit', type: 'shortText' }, // invalid — drop
      { id: 'has-hyphen', type: 'shortText' }, // invalid — drop
      { id: 'ok_id', type: 'shortText', i18n: { en: { label: 'OK' } } },
    ],
  });
  assert.equal(out.fields.length, 1);
  assert.equal(out.fields[0].id, 'ok_id');
});

test('sanitizeFormSchema: dedupes by id (first wins)', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'dup', type: 'shortText', i18n: { en: { label: 'First' } } },
      { id: 'dup', type: 'longText', i18n: { en: { label: 'Second' } } },
      { id: 'uniq', type: 'shortText', i18n: { en: { label: 'Third' } } },
    ],
  });
  assert.equal(out.fields.length, 2);
  assert.equal(out.fields[0].id, 'dup');
  assert.equal(out.fields[0].type, 'shortText');
  assert.equal(out.fields[0].i18n.en.label, 'First');
  assert.equal(out.fields[1].id, 'uniq');
});

test('sanitizeFormSchema: drops unknown types', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'bad', type: 'file' }, // not in FORM_FIELD_TYPES
      { id: 'good', type: 'shortText', i18n: { en: { label: 'Good' } } },
    ],
  });
  assert.equal(out.fields.length, 1);
  assert.equal(out.fields[0].id, 'good');
});

test('sanitizeFormSchema: select without options is dropped', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'empty_sel', type: 'select', options: [] },
      { id: 'good', type: 'select', options: [{ value: 'a', i18n: { en: { label: 'A' } } }] },
    ],
  });
  assert.equal(out.fields.length, 1);
  assert.equal(out.fields[0].id, 'good');
});

test('sanitizeFormSchema: legacy i18nLabelKey is preserved (SwimRight compat)', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'legacy', type: 'longText', required: true, maxLength: 500, i18nLabelKey: 'swimmingExperienceLabel' },
    ],
  });
  assert.equal(out.fields.length, 1);
  assert.equal(out.fields[0].id, 'legacy');
  assert.equal(out.fields[0].i18nLabelKey, 'swimmingExperienceLabel');
  assert.equal(out.fields[0].required, true);
  assert.equal(out.fields[0].maxLength, 500);
});

test('sanitizeFormSchema: showIf referencing an unknown field is dropped', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'a', type: 'shortText', i18n: { en: { label: 'A' } }, showIf: { fieldId: 'nope', equals: 'x' } },
    ],
  });
  assert.equal(out.fields.length, 1);
  assert.equal(out.fields[0].showIf, undefined);
});

test('sanitizeFormSchema: showIf referencing a non-select/checkbox target is dropped', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'textfield', type: 'shortText', i18n: { en: { label: 'Text' } } },
      { id: 'dep', type: 'longText', i18n: { en: { label: 'Dep' } }, showIf: { fieldId: 'textfield', equals: 'anything' } },
    ],
  });
  const dep = out.fields.find((f) => f.id === 'dep');
  assert.equal(dep.showIf, undefined);
});

test('sanitizeFormSchema: showIf for select with missing option-value is dropped', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'sel', type: 'select', options: [{ value: 'yes', i18n: { en: { label: 'Yes' } } }, { value: 'no', i18n: { en: { label: 'No' } } }] },
      { id: 'fup', type: 'shortText', i18n: { en: { label: 'Follow-up' } }, showIf: { fieldId: 'sel', equals: 'maybe' } },
    ],
  });
  const fup = out.fields.find((f) => f.id === 'fup');
  assert.equal(fup.showIf, undefined);
});

test('sanitizeFormSchema: showIf for checkbox with non-boolean equals is dropped', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'chk', type: 'checkbox', i18n: { en: { label: 'Chk' } } },
      { id: 'fup', type: 'shortText', i18n: { en: { label: 'Fup' } }, showIf: { fieldId: 'chk', equals: 'yes' } },
    ],
  });
  const fup = out.fields.find((f) => f.id === 'fup');
  assert.equal(fup.showIf, undefined);
});

test('sanitizeFormSchema: showIf valid select reference is preserved', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'prev', type: 'select', options: [{ value: 'yes', i18n: { en: { label: 'Yes' } } }, { value: 'no', i18n: { en: { label: 'No' } } }] },
      { id: 'detail', type: 'longText', i18n: { en: { label: 'Detail' } }, showIf: { fieldId: 'prev', equals: 'yes' } },
    ],
  });
  const detail = out.fields.find((f) => f.id === 'detail');
  assert.deepEqual(detail.showIf, { fieldId: 'prev', equals: 'yes' });
});

test('sanitizeFormSchema: circular showIf chain is broken (at least one link dropped)', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'a', type: 'select', options: [{ value: 'x', i18n: { en: { label: 'X' } } }], showIf: { fieldId: 'b', equals: 'x' } },
      { id: 'b', type: 'select', options: [{ value: 'x', i18n: { en: { label: 'X' } } }], showIf: { fieldId: 'a', equals: 'x' } },
    ],
  });
  const a = out.fields.find((f) => f.id === 'a');
  const b = out.fields.find((f) => f.id === 'b');
  const chained = [a?.showIf, b?.showIf].filter(Boolean).length;
  assert.ok(chained < 2, 'at least one side of the cycle should have been dropped');
});

test('sanitizeFormSchema: caps number of fields', () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, type: 'shortText', i18n: { en: { label: `F${i}` } } }));
  const out = sanitizeFormSchema({ fields: many });
  assert.ok(out.fields.length <= 40, 'should cap at 40');
});

test('sanitizeFormSchema: caps string constraints', () => {
  const out = sanitizeFormSchema({
    fields: [
      { id: 'big', type: 'longText', maxLength: 99999, i18n: { en: { label: 'Big' } } },
    ],
  });
  assert.equal(out.fields[0].maxLength, 5000);
});

// ───────────────────────── isFieldVisible ─────────────────────

test('isFieldVisible: field with no showIf is always visible', () => {
  assert.equal(isFieldVisible({ id: 'a', type: 'shortText' }, {}), true);
  assert.equal(isFieldVisible({ id: 'a', type: 'shortText' }, { x: 'y' }), true);
});

test('isFieldVisible: select match', () => {
  const field = { id: 'detail', type: 'shortText', showIf: { fieldId: 'prev', equals: 'yes' } };
  assert.equal(isFieldVisible(field, { prev: 'yes' }), true);
  assert.equal(isFieldVisible(field, { prev: 'no' }), false);
  assert.equal(isFieldVisible(field, {}), false);
});

test('isFieldVisible: checkbox match', () => {
  const field = { id: 'detail', type: 'shortText', showIf: { fieldId: 'chk', equals: true } };
  assert.equal(isFieldVisible(field, { chk: true }), true);
  assert.equal(isFieldVisible(field, { chk: 'true' }), true, 'string-"true" from serialized form data counts');
  assert.equal(isFieldVisible(field, { chk: false }), false);
  assert.equal(isFieldVisible(field, {}), false);
});

// ─────────────────── validateAnswersAgainstSchema ───────────────────

test('validateAnswersAgainstSchema: no schema → always OK', () => {
  assert.equal(validateAnswersAgainstSchema({ anything: 'goes' }, []), null);
});

test('validateAnswersAgainstSchema: required field missing → error', () => {
  const err = validateAnswersAgainstSchema({}, [
    { id: 'name', type: 'shortText', required: true, i18n: { en: { label: 'Name' } } },
  ]);
  assert.equal(err, 'required:name');
});

test('validateAnswersAgainstSchema: hidden required field does NOT block submission', () => {
  const fields = [
    { id: 'had_experience', type: 'select', required: false, options: [{ value: 'yes' }, { value: 'no' }] },
    { id: 'details', type: 'longText', required: true, i18n: { en: { label: 'Details' } }, showIf: { fieldId: 'had_experience', equals: 'yes' } },
  ];
  // User answered "no" → details should be hidden → no "required:details" error.
  const err = validateAnswersAgainstSchema({ had_experience: 'no' }, fields);
  assert.equal(err, null);
});

test('validateAnswersAgainstSchema: visible-required-missing → error', () => {
  const fields = [
    { id: 'had_experience', type: 'select', required: false, options: [{ value: 'yes' }, { value: 'no' }] },
    { id: 'details', type: 'longText', required: true, i18n: { en: { label: 'Details' } }, showIf: { fieldId: 'had_experience', equals: 'yes' } },
  ];
  const err = validateAnswersAgainstSchema({ had_experience: 'yes' }, fields);
  assert.equal(err, 'required:details');
});

test('validateAnswerForField: number min/max enforced', () => {
  const field = { id: 'age', type: 'number', min: 0, max: 18 };
  assert.equal(validateAnswerForField(field, 10), null);
  assert.equal(validateAnswerForField(field, -1), 'min:age');
  assert.equal(validateAnswerForField(field, 25), 'max:age');
});

test('validateAnswerForField: select enum enforced', () => {
  const field = { id: 'color', type: 'select', options: [{ value: 'red' }, { value: 'blue' }] };
  assert.equal(validateAnswerForField(field, 'red'), null);
  assert.equal(validateAnswerForField(field, 'green'), 'enum:color');
});

test('validateAnswerForField: longText maxLength enforced', () => {
  const field = { id: 'note', type: 'longText', maxLength: 10 };
  assert.equal(validateAnswerForField(field, 'short'), null);
  assert.equal(validateAnswerForField(field, 'this is way too long'), 'maxLength:note');
});

// ─────────────── sanitizeApplication: historical-data preservation ───────────────

test('sanitizeApplication: preserves arbitrary answer keys for forward/backward compat', () => {
  const out = sanitizeApplication({
    parentFirstName: 'A',
    parentLastName: 'B',
    email: 'a@b.com',
    opportunityAnswers: {
      // Field that no longer exists in the current schema — must still be stored.
      removed_field: 'old answer',
      // Field with a new id — stored verbatim.
      newField: 'fresh answer',
    },
  });
  assert.equal(out.answers.removed_field, 'old answer');
  assert.equal(out.answers.newField, 'fresh answer');
});

test('sanitizeApplication: drops malformed answer keys (defense-in-depth)', () => {
  const out = sanitizeApplication({
    parentFirstName: 'A', parentLastName: 'B', email: 'a@b.com',
    opportunityAnswers: {
      'has space': 'nope',
      'a-field': 'nope',
      aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa: 'too long key',
      good_key: 'kept',
    },
  });
  assert.equal(out.answers.good_key, 'kept');
  assert.equal(out.answers['has space'], undefined);
  assert.equal(out.answers['a-field'], undefined);
});

// ─────────────── sanity: FORM_FIELD_TYPES is the complete menu ───────────────

test('FORM_FIELD_TYPES: the admin palette types all map cleanly', () => {
  const expected = ['shortText', 'longText', 'number', 'email', 'phone', 'date', 'select', 'checkbox'];
  for (const t of expected) assert.ok(FORM_FIELD_TYPES.has(t), `missing type: ${t}`);
});
