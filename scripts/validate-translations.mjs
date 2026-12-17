#!/usr/bin/env node
/**
 * Translation validator for BSUSA i18n dictionaries.
 *
 * Checks:
 *  - All non-EN locales have every key present in EN.
 *  - No locale has orphan keys (keys not in EN).
 *  - Interpolation placeholders ({name}, {year}, ...) match between EN and each translation.
 *  - Arrays (like `steps`, `uses`) have matching lengths across locales.
 *  - Flags "untranslated" fields: non-EN values that are byte-identical to EN (allowing
 *    legal/brand strings in a configured allowlist).
 *  - Prints a human-readable summary and exits non-zero if required translations are missing.
 *
 * Usage:
 *   node scripts/validate-translations.mjs            # report + exit 0 if clean, 1 if missing
 *   node scripts/validate-translations.mjs --strict   # also fail on untranslated-match warnings
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', 'locales');
const LOCALES = ['en', 'ru', 'es'];
const FILES = ['common.json', 'pages.json', 'programs.json', 'forms.json', 'articles.json', 'legal.json', 'opportunities.json'];

const strict = process.argv.includes('--strict');

/**
 * Values that are allowed to match the English source verbatim across locales:
 * legal/brand strings, email addresses, specific statutory language, etc.
 * If a translated value matches EN and the path isn't on this list, it's flagged
 * as "likely untranslated" so reviewers can spot-check.
 */
const IDENTICAL_ALLOWLIST = new Set([
  // Legal names, brand, EIN, address pieces, emails
  'about.registration.legalName',
  'about.registration.einValue',
  'about.registration.stateValue', // deliberately translated in RU/ES
  'contact.addressBody1',
  'contact.addressBody2',
  'contact.addressBody3',
  'contact.addressBody4',
  'contact.orgLegalValue',
  'contact.orgEinValue',
  'about.officers', // handled below (array of same name values is OK)
  'donate.taxLegalValue',
  'donate.taxEinValue',
  // Required verbatim statutory disclosures
  'footer.flDisclosureEnglish',
]);

function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function flatten(obj, prefix = '') {
  const out = {};
  if (obj === null || obj === undefined) {
    out[prefix] = obj;
    return out;
  }
  if (Array.isArray(obj)) {
    out[prefix + '.__length'] = obj.length;
    obj.forEach((item, i) => Object.assign(out, flatten(item, `${prefix}[${i}]`)));
    return out;
  }
  if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const p = prefix ? `${prefix}.${k}` : k;
      Object.assign(out, flatten(v, p));
    }
    return out;
  }
  out[prefix] = obj;
  return out;
}

function placeholders(str) {
  if (typeof str !== 'string') return [];
  return [...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

const issues = {
  missing: [], // required keys missing in RU/ES
  orphan: [],  // keys in RU/ES not present in EN
  placeholder: [],
  arrayLength: [],
  untranslated: [], // soft warning
};

for (const f of FILES) {
  const en = loadJson(path.join(ROOT, 'en', f));
  const enFlat = flatten(en);
  for (const loc of LOCALES.filter((l) => l !== 'en')) {
    const file = path.join(ROOT, loc, f);
    if (!fs.existsSync(file)) {
      issues.missing.push({ locale: loc, file: f, key: '<entire file>' });
      continue;
    }
    const locObj = loadJson(file);
    const locFlat = flatten(locObj);

    for (const [key, enVal] of Object.entries(enFlat)) {
      if (!(key in locFlat)) {
        issues.missing.push({ locale: loc, file: f, key });
        continue;
      }
      const locVal = locFlat[key];
      // Array length check
      if (key.endsWith('.__length')) {
        if (locVal !== enVal) {
          issues.arrayLength.push({ locale: loc, file: f, key, en: enVal, got: locVal });
        }
        continue;
      }
      // Placeholder check (only applicable to strings)
      if (typeof enVal === 'string' && typeof locVal === 'string') {
        const enP = placeholders(enVal);
        const locP = placeholders(locVal);
        if (!sameSet(enP, locP)) {
          issues.placeholder.push({ locale: loc, file: f, key, en: enP, got: locP });
        }
        // Untranslated-match check
        const dotPath = key.replace(/\[\d+\]/g, ''); // strip array indices for allowlist lookups
        const stripped = key.replace(/^.*?\./, ''); // without top-level section
        if (enVal === locVal && enVal.length > 3 &&
            !IDENTICAL_ALLOWLIST.has(stripped) &&
            !/^\s*[0-9A-Z]{2,}[-/:]?[0-9A-Z]*\s*$/.test(enVal) && // IDs, phone-like
            !/@/.test(enVal) // email
        ) {
          issues.untranslated.push({ locale: loc, file: f, key, value: enVal });
        }
      }
    }

    for (const key of Object.keys(locFlat)) {
      if (!(key in enFlat)) {
        issues.orphan.push({ locale: loc, file: f, key });
      }
    }
  }
}

function printGroup(name, arr, { max = 20 } = {}) {
  if (arr.length === 0) return;
  console.log(`\n${name} (${arr.length}):`);
  for (const item of arr.slice(0, max)) {
    console.log('  -', JSON.stringify(item));
  }
  if (arr.length > max) console.log(`  ... and ${arr.length - max} more`);
}

printGroup('MISSING (required)', issues.missing);
printGroup('ORPHAN keys (not in EN)', issues.orphan);
printGroup('PLACEHOLDER mismatch', issues.placeholder);
printGroup('ARRAY length mismatch', issues.arrayLength);
printGroup('WARN: identical to EN (likely untranslated)', issues.untranslated, { max: 10 });

const required = issues.missing.length + issues.orphan.length + issues.placeholder.length + issues.arrayLength.length;
const soft = issues.untranslated.length;

console.log('');
console.log(`Required issues: ${required}`);
console.log(`Soft warnings:   ${soft}`);

if (required > 0) {
  console.error('\nTranslation validation FAILED (required issues above).');
  process.exit(1);
}
if (strict && soft > 0) {
  console.error('\n--strict: failing on soft warnings.');
  process.exit(1);
}

console.log('\nAll required translations present ✓');
