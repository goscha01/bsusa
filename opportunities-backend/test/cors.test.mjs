/**
 * Unit tests for lib/cors.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cors, reply } from '../lib/cors.mjs';

function withAllowed(value, fn) {
  const prev = process.env.ALLOWED_ORIGIN;
  process.env.ALLOWED_ORIGIN = value;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.ALLOWED_ORIGIN;
    else process.env.ALLOWED_ORIGIN = prev;
  }
}

test('cors reflects a matching origin', () => {
  withAllowed('https://www.betterstartusa.org,https://www.bsusa.org', () => {
    const h = cors({ headers: { origin: 'https://www.bsusa.org' } });
    assert.equal(h['Access-Control-Allow-Origin'], 'https://www.bsusa.org');
    assert.equal(h.Vary, 'Origin');
  });
});

test('cors falls back to first allowed origin when unmatched', () => {
  withAllowed('https://www.betterstartusa.org,https://www.bsusa.org', () => {
    const h = cors({ headers: { origin: 'https://attacker.example' } });
    assert.equal(h['Access-Control-Allow-Origin'], 'https://www.betterstartusa.org');
  });
});

test('cors handles missing origin header', () => {
  withAllowed('https://www.betterstartusa.org', () => {
    const h = cors({ headers: {} });
    assert.equal(h['Access-Control-Allow-Origin'], 'https://www.betterstartusa.org');
  });
});

test('cors with empty ALLOWED_ORIGIN', () => {
  withAllowed('', () => {
    const h = cors({ headers: { origin: 'https://whatever' } });
    assert.equal(h['Access-Control-Allow-Origin'], '');
  });
});

test('reply assembles JSON response', () => {
  const r = reply(200, { ok: true }, { 'Access-Control-Allow-Origin': '*' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['content-type'], 'application/json');
  assert.equal(r.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(r.body, JSON.stringify({ ok: true }));
});

test('reply with undefined body yields empty string', () => {
  const r = reply(204, undefined, { 'Access-Control-Allow-Origin': '*' });
  assert.equal(r.body, '');
});
