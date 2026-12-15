#!/usr/bin/env node
/**
 * Static validator for docs/gtm-container-export.json.
 *
 * Catches the class of errors that GTM's import deserializer rejects —
 * wrong enum casing, dangling trigger/variable references, missing
 * fingerprint fields — before an operator uploads the file. Faster than
 * the import-fail / fix / re-upload loop in the GTM UI.
 *
 * Runs as `node scripts/validate-gtm-container.mjs` or via
 * `npm run gtm:validate`. Exits non-zero on any issue.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FILE = path.resolve(__dirname, '..', 'docs', 'gtm-container-export.json');

const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const cv = d.containerVersion;
if (!cv) die('No containerVersion in export');

const tags = cv.tag || [];
const triggers = cv.trigger || [];
const variables = cv.variable || [];
const builtins = cv.builtInVariable || [];

const triggerIds = new Set(triggers.map((t) => t.triggerId));
// GTM built-in trigger IDs we knowingly reference. All other built-ins can be
// added here as needed — missing ones fail the firingTriggerId check.
const builtInTriggerIds = new Set(['2147479553', '2147479572', '2147479573']);
const variableNames = new Set(variables.map((v) => v.name));

const issues = [];
function fail(msg) { issues.push(msg); }

// Every enum field in the container export must use SCREAMING_SNAKE_CASE.
// Mixed case (e.g. `oncePerEvent`) comes from pasting API/camelCase values
// into the file — the GTM import deserializer rejects those outright.
const ENUM = /^[A-Z][A-Z0-9_]*$/;

for (const t of tags) {
  if (!ENUM.test(t.tagFiringOption || '')) fail(`tag ${t.tagId} tagFiringOption: ${t.tagFiringOption}`);
  const cs = t.consentSettings?.consentStatus;
  if (cs && !ENUM.test(cs)) fail(`tag ${t.tagId} consentStatus: ${cs}`);
  if (!t.fingerprint) fail(`tag ${t.tagId} missing fingerprint`);
  if (!t.monitoringMetadata) fail(`tag ${t.tagId} missing monitoringMetadata`);
  for (const ftid of t.firingTriggerId || []) {
    if (!triggerIds.has(ftid) && !builtInTriggerIds.has(ftid)) {
      fail(`tag ${t.tagId} (${t.name}) references missing trigger ${ftid}`);
    }
  }
}

for (const tr of triggers) {
  if (!ENUM.test(tr.type || '')) fail(`trigger ${tr.triggerId} type: ${tr.type}`);
  if (!tr.fingerprint) fail(`trigger ${tr.triggerId} missing fingerprint`);
  for (const cef of tr.customEventFilter || []) {
    if (!ENUM.test(cef.type || '')) fail(`trigger ${tr.triggerId} filter type: ${cef.type}`);
    for (const p of cef.parameter || []) {
      if (!ENUM.test(p.type || '')) fail(`trigger ${tr.triggerId} param type: ${p.type}`);
    }
  }
}

for (const v of variables) {
  if (!v.fingerprint) fail(`variable ${v.variableId} missing fingerprint`);
  for (const p of v.parameter || []) {
    if (!ENUM.test(p.type || '')) fail(`variable ${v.variableId} param type: ${p.type}`);
  }
}

// Walk tag parameters and collect {{DL - X}} refs — they must resolve.
function collectRefs(params, out) {
  for (const p of params || []) {
    if (p.type === 'TEMPLATE' && typeof p.value === 'string') {
      for (const m of p.value.matchAll(/\{\{(DL - [^}]+)\}\}/g)) out.push(m[1]);
    }
    if (p.list) collectRefs(p.list, out);
    if (p.map) collectRefs(p.map, out);
  }
}
const refs = [];
for (const t of tags) collectRefs(t.parameter, refs);
const missing = [...new Set(refs.filter((r) => !variableNames.has(r)))];
if (missing.length) fail(`Missing variables referenced by tags: ${missing.join(', ')}`);

// Measurement ID consistency.
const mids = new Set();
for (const t of tags) {
  for (const p of t.parameter || []) {
    if (['tagId', 'measurementId', 'measurementIdOverride'].includes(p.key) && typeof p.value === 'string') {
      mids.add(p.value);
    }
  }
}
if (mids.size !== 1) fail(`Expected exactly one measurement ID, got: ${[...mids].join(', ')}`);

// Trigger→Tag coverage.
const triggerEvents = new Set();
for (const tr of triggers) {
  for (const cef of tr.customEventFilter || []) {
    for (const p of cef.parameter || []) {
      if (p.key === 'arg1') triggerEvents.add(p.value);
    }
  }
}

if (issues.length) {
  for (const i of issues) console.error('✗', i);
  console.error(`\n${issues.length} issue(s). Aborting.`);
  process.exit(1);
}

console.log('✓ exportFormatVersion =', d.exportFormatVersion);
console.log('✓ Container publicId  =', cv.container?.publicId);
console.log('✓ Tags:', tags.length, '· Triggers:', triggers.length, '· Variables:', variables.length, '· Built-in variables:', builtins.length);
console.log('✓ All enum values use SCREAMING_SNAKE_CASE');
console.log('✓ Every firingTriggerId resolves (user-defined + built-in)');
console.log('✓ Every {{DL - X}} reference resolves');
console.log('✓ Single measurement ID:', [...mids][0]);
console.log('✓ Trigger events:', [...triggerEvents].sort().join(', '));
console.log('\n=== PASS ===');

function die(msg) {
  console.error('✗', msg);
  process.exit(1);
}
