/**
 * Pure-helper tests for the analytics core.
 * Run: `node --test lib/analytics-core.test.mjs`
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  classifyInboxFromEmail,
  isTestModeFromPk,
  suffixForMode,
} from "./analytics-core.mjs";

// --- classifyInboxFromEmail -----------------------------------------------

test("classifyInboxFromEmail: donations@ → 'donations'", () => {
  assert.equal(classifyInboxFromEmail("donations@betterstartusa.org"), "donations");
});

test("classifyInboxFromEmail: help@ → 'help'", () => {
  assert.equal(classifyInboxFromEmail("help@betterstartusa.org"), "help");
});

test("classifyInboxFromEmail: info@ → 'info'", () => {
  assert.equal(classifyInboxFromEmail("info@betterstartusa.org"), "info");
});

test("classifyInboxFromEmail: case-insensitive", () => {
  assert.equal(classifyInboxFromEmail("DONATIONS@BetterStartUSA.org"), "donations");
  assert.equal(classifyInboxFromEmail("Help@BETTERSTARTUSA.ORG"), "help");
});

test("classifyInboxFromEmail: trims whitespace", () => {
  assert.equal(classifyInboxFromEmail("  donations@betterstartusa.org  "), "donations");
});

test("classifyInboxFromEmail: unknown local-part → 'other'", () => {
  assert.equal(classifyInboxFromEmail("sayapingeorge@gmail.com"), "other");
  assert.equal(classifyInboxFromEmail("noreply@betterstartusa.org"), "other");
});

test("classifyInboxFromEmail: non-string input → 'other'", () => {
  assert.equal(classifyInboxFromEmail(undefined), "other");
  assert.equal(classifyInboxFromEmail(null), "other");
  assert.equal(classifyInboxFromEmail(42), "other");
});

test("REGRESSION: NO email is ever preserved in the return value", () => {
  // Protect against anyone changing the return type to include the raw
  // address. The event would then leak PII into dataLayer and GA4.
  const r = classifyInboxFromEmail("donations@betterstartusa.org");
  assert.ok(!String(r).includes("@"), "inbox classifier must not return an email");
  assert.ok(!String(r).includes("betterstartusa"), "inbox classifier must not leak the domain");
});

// --- isTestModeFromPk -----------------------------------------------------

test("isTestModeFromPk: pk_test_... → true", () => {
  assert.equal(isTestModeFromPk("pk_test_51UiIovH3LX9abc"), true);
});

test("isTestModeFromPk: pk_live_... → false", () => {
  assert.equal(isTestModeFromPk("pk_live_51UiNi6HeXW0abc"), false);
});

test("isTestModeFromPk: unknown prefix → true (fail-safe)", () => {
  // Missing or malformed keys must be treated as test mode so a
  // misconfigured build cannot accidentally fire production conversions.
  assert.equal(isTestModeFromPk(""), true);
  assert.equal(isTestModeFromPk(undefined), true);
  assert.equal(isTestModeFromPk("not-a-key"), true);
  assert.equal(isTestModeFromPk(null), true);
});

// --- suffixForMode --------------------------------------------------------

test("suffixForMode: isTest=true appends '_test'", () => {
  assert.equal(suffixForMode("donation_completed", { isTest: true }), "donation_completed_test");
  assert.equal(suffixForMode("organization_donation_completed", { isTest: true }), "organization_donation_completed_test");
});

test("suffixForMode: isTest=false returns name unchanged", () => {
  assert.equal(suffixForMode("donation_completed", { isTest: false }), "donation_completed");
});

test("REGRESSION: conversion imports can discriminate test vs prod by event name alone", () => {
  // Google Ads conversion imports are configured on the un-suffixed event
  // name. Test-mode donations MUST produce a different event name — never
  // the same one with a flag — because operators can mis-configure filters.
  const prodName = suffixForMode("donation_completed", { isTest: false });
  const testName = suffixForMode("donation_completed", { isTest: true });
  assert.notEqual(prodName, testName);
});
