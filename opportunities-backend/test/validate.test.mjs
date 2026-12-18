/**
 * Unit tests for lib/validate.mjs. Pure functions — no AWS SDK.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  isHoneypot,
  sanitizeApplication,
  validateApplication,
  cleanSlug,
  cleanIdempotencyKey,
  cleanLocale,
  age,
  str,
  bool,
  EMAIL_RE,
  SLUG_RE,
  ZIP_RE,
  ALLOWED_OPP_STATUSES,
  APPLY_ENABLED_STATUSES,
} from '../lib/validate.mjs';

test('honeypot: missing hp field is clean', () => {
  assert.equal(isHoneypot({}), false);
  assert.equal(isHoneypot({ hp: '' }), false);
  assert.equal(isHoneypot({ hp: '   ' }), false);
});

test('honeypot: any non-empty value is a bot', () => {
  assert.equal(isHoneypot({ hp: 'bot' }), true);
  assert.equal(isHoneypot({ hp: 'http://evil.example' }), true);
});

test('cleanSlug: valid', () => {
  assert.equal(cleanSlug('adaptive-swimming'), 'adaptive-swimming');
  assert.equal(cleanSlug('ADAPTIVE-SWIMMING'), 'adaptive-swimming');
  assert.equal(cleanSlug('  swim  '), 'swim');
});

test('cleanSlug: invalid rejected', () => {
  assert.equal(cleanSlug(''), null);
  assert.equal(cleanSlug('-leading-dash'), null);
  assert.equal(cleanSlug('under_score'), null);
  assert.equal(cleanSlug('has spaces'), null);
  assert.equal(cleanSlug('x'.repeat(65)), null);
  assert.equal(cleanSlug(null), null);
  assert.equal(cleanSlug(123), null);
});

test('cleanIdempotencyKey: UUID-style valid', () => {
  const v = '550e8400-e29b-41d4-a716-446655440000';
  assert.equal(cleanIdempotencyKey(v), v);
});

test('cleanIdempotencyKey: too short rejected', () => {
  assert.equal(cleanIdempotencyKey('short'), null);
});

test('cleanIdempotencyKey: invalid chars rejected', () => {
  assert.equal(cleanIdempotencyKey('has/slash'), null);
  assert.equal(cleanIdempotencyKey('has spaces too'), null);
});

test('cleanLocale', () => {
  assert.equal(cleanLocale('en'), 'en');
  assert.equal(cleanLocale('RU'), 'ru');
  assert.equal(cleanLocale('es'), 'es');
  assert.equal(cleanLocale('fr'), null);
  assert.equal(cleanLocale(''), null);
});

test('age coercion + bounds', () => {
  assert.equal(age(10), 10);
  assert.equal(age('7'), 7);
  assert.equal(age(0), 0);
  assert.equal(age(120), 120);
  assert.equal(age(-1), null);
  assert.equal(age(121), null);
  assert.equal(age('ten'), null);
  assert.equal(age(null), null);
  assert.equal(age(undefined), null);
});

test('str trims and caps length', () => {
  assert.equal(str('  hi  ', 10), 'hi');
  assert.equal(str('x'.repeat(100), 10), 'xxxxxxxxxx');
  assert.equal(str(null, 10), '');
  assert.equal(str(42, 10), '');
});

test('bool accepts boolean and "true"', () => {
  assert.equal(bool(true), true);
  assert.equal(bool('true'), true);
  assert.equal(bool(false), false);
  assert.equal(bool('false'), false);
  assert.equal(bool(0), false);
  assert.equal(bool(null), false);
});

test('EMAIL_RE', () => {
  assert.match('alice@example.com', EMAIL_RE);
  assert.match('a@b.co', EMAIL_RE);
  assert.doesNotMatch('no-at-sign', EMAIL_RE);
  assert.doesNotMatch('no@domain', EMAIL_RE);
});

test('SLUG_RE', () => {
  assert.match('a', SLUG_RE);
  assert.match('a-b-c', SLUG_RE);
  assert.doesNotMatch('-leading', SLUG_RE);
  assert.doesNotMatch('UPPER', SLUG_RE);
});

test('ZIP_RE', () => {
  assert.match('33180', ZIP_RE);
  assert.match('33180-1234', ZIP_RE);
  assert.doesNotMatch('3318', ZIP_RE);
  assert.doesNotMatch('abcde', ZIP_RE);
});

test('ALLOWED_OPP_STATUSES contents', () => {
  for (const s of ['draft', 'coming_soon', 'open', 'limited', 'waitlist', 'closed', 'expired', 'archived']) {
    assert.ok(ALLOWED_OPP_STATUSES.has(s), `expected ${s} in set`);
  }
  assert.equal(ALLOWED_OPP_STATUSES.has('deleted'), false);
});

test('APPLY_ENABLED_STATUSES is a strict subset of OPP statuses', () => {
  for (const s of APPLY_ENABLED_STATUSES) {
    assert.ok(ALLOWED_OPP_STATUSES.has(s), `${s} is not an opportunity status`);
  }
  // coming_soon and draft must not enable applications
  assert.equal(APPLY_ENABLED_STATUSES.has('coming_soon'), false);
  assert.equal(APPLY_ENABLED_STATUSES.has('draft'), false);
  assert.equal(APPLY_ENABLED_STATUSES.has('closed'), false);
  assert.equal(APPLY_ENABLED_STATUSES.has('expired'), false);
  assert.equal(APPLY_ENABLED_STATUSES.has('archived'), false);
});

test('sanitizeApplication: minimal valid payload', () => {
  const out = sanitizeApplication({
    parentFirstName: 'Alice',
    parentLastName: 'Smith',
    email: 'alice@example.com',
    phone: '305-555-0100',
    preferredLanguage: 'English',
    county: 'miami-dade',
    zip: '33180',
    consentPrivacy: true,
    consentContact: true,
    consentShareWithProvider: true,
  });
  assert.equal(out.applicant.parentFirstName, 'Alice');
  assert.equal(out.applicant.parentLastName, 'Smith');
  assert.equal(out.applicant.email, 'alice@example.com');
  assert.equal(out.consents.privacy, true);
  assert.equal(out.consents.contactByFoundation, true);
  assert.equal(out.consents.shareWithProvider, true);
  assert.deepEqual(out.answers, {});
});

test('sanitizeApplication: opportunityAnswers filtered', () => {
  const out = sanitizeApplication({
    parentFirstName: 'A',
    parentLastName: 'B',
    email: 'a@b.co',
    opportunityAnswers: {
      swimmingExperience: 'none',
      preferredSchedule: 'weekends',
      __proto__: { danger: true },
      'has spaces': 'rejected',
      goodKey: 'kept',
      number: 7,
      boolean: true,
      nested: { ignored: true },
      array: [1, 2, 3],
    },
  });
  assert.equal(out.answers.swimmingExperience, 'none');
  assert.equal(out.answers.preferredSchedule, 'weekends');
  assert.equal(out.answers.goodKey, 'kept');
  assert.equal(out.answers.number, 7);
  assert.equal(out.answers.boolean, true);
  assert.equal(out.answers.nested, undefined);
  assert.equal(out.answers.array, undefined);
  assert.equal(out.answers['has spaces'], undefined);
});

test('sanitizeApplication: childAge extracted and validated', () => {
  const out1 = sanitizeApplication({ childAge: 6 });
  assert.equal(out1.answers.childAge, 6);
  const out2 = sanitizeApplication({ childAge: 'seven' });
  assert.equal(out2.answers.childAge, undefined);
  const out3 = sanitizeApplication({ childAge: 150 });
  assert.equal(out3.answers.childAge, undefined);
});

test('sanitizeApplication: known PII-risk fields are not accepted', () => {
  const out = sanitizeApplication({
    ssn: '123-45-6789',
    i94: 'ABC12345',
    medicalDiagnosis: 'autism spectrum disorder',
  });
  // None of these should end up anywhere in the returned object.
  const flat = JSON.stringify(out);
  assert.equal(flat.includes('123-45-6789'), false);
  assert.equal(flat.includes('ABC12345'), false);
  assert.equal(flat.includes('autism'), false);
});

test('validateApplication: missing name', () => {
  const data = sanitizeApplication({ email: 'a@b.co', consentPrivacy: true, consentContact: true });
  assert.equal(validateApplication(data), 'missing_name');
});

test('validateApplication: invalid email', () => {
  const data = sanitizeApplication({
    parentFirstName: 'A',
    parentLastName: 'B',
    email: 'not-email',
    consentPrivacy: true,
    consentContact: true,
  });
  assert.equal(validateApplication(data), 'invalid_email');
});

test('validateApplication: consent required', () => {
  const data = sanitizeApplication({
    parentFirstName: 'A',
    parentLastName: 'B',
    email: 'a@b.co',
    consentPrivacy: false,
    consentContact: true,
  });
  assert.equal(validateApplication(data), 'consent_privacy_required');
});

test('validateApplication: contact consent required', () => {
  const data = sanitizeApplication({
    parentFirstName: 'A',
    parentLastName: 'B',
    email: 'a@b.co',
    consentPrivacy: true,
    consentContact: false,
  });
  assert.equal(validateApplication(data), 'consent_contact_required');
});

test('validateApplication: valid returns null', () => {
  const data = sanitizeApplication({
    parentFirstName: 'A',
    parentLastName: 'B',
    email: 'a@b.co',
    consentPrivacy: true,
    consentContact: true,
  });
  assert.equal(validateApplication(data), null);
});
