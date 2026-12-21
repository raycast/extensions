import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  computeElapsedMs,
  computeRemainingMs,
  displayRemainingSec,
  formatSessionTimer,
  isSnoozed,
} from "../src/lib/clock.ts";
import { BUILTIN_CATEGORIES, SEED_PRESETS } from "../src/lib/defaults.ts";
import type { Mode, State } from "../src/lib/types.ts";
import {
  combineEffectiveRules,
  evaluateSiteDecision,
  normalizeSitePattern,
  parseSitesText,
  validateAck,
  validateEventV1,
  validateRequestV1,
  validateState,
} from "../src/lib/validate.ts";

const fixturesDir = path.resolve(import.meta.dirname, "..", "fixtures");

test("round-trips shared wire fixtures identically", () => {
  const stateRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, "state-v1.json"), "utf8"));
  const state = validateState(stateRaw);
  assert.equal(state.id, "11111111-1111-4111-8111-111111111111");
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(state))), state);

  const reqsRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, "requests-v1.json"), "utf8")) as unknown[];
  assert.equal(reqsRaw.length, 8);
  for (const r of reqsRaw) {
    const valid = validateRequestV1(r);
    assert.deepEqual(validateRequestV1(JSON.parse(JSON.stringify(valid))), valid);
  }

  const acksRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, "acks-v1.json"), "utf8")) as unknown[];
  assert.equal(acksRaw.length, 2);
  for (const a of acksRaw) {
    const valid = validateAck(a);
    assert.deepEqual(validateAck(JSON.parse(JSON.stringify(valid))), valid);
  }

  const eventsRaw = JSON.parse(fs.readFileSync(path.join(fixturesDir, "events-v1.json"), "utf8")) as unknown[];
  assert.equal(eventsRaw.length, 2);
  for (const e of eventsRaw) {
    const valid = validateEventV1(e);
    assert.deepEqual(validateEventV1(JSON.parse(JSON.stringify(valid))), valid);
  }
});

test("rejects unknown versions and malformed wire payloads", () => {
  assert.throws(() => validateState({ v: 2, id: "11111111-1111-4111-8111-111111111111" }), /Unsupported state version/);
  assert.throws(
    () =>
      validateRequestV1({
        v: 1,
        requestId: "not-a-uuid",
        sessionId: "11111111-1111-4111-8111-111111111111",
        expiresAt: 1000,
        op: "pause",
      }),
    /Invalid requestId/,
  );
  assert.throws(
    () =>
      validateEventV1({
        v: 1,
        eventId: "wrong-id",
        sessionId: "11111111-1111-4111-8111-111111111111",
        rev: 1,
        at: 1000,
        event: "onStart",
        goal: "Focus",
        elapsedMs: 0,
        blockedCount: 0,
      }),
    /Invalid event\.eventId/,
  );
});

test("matches shared rules-cases fixture exactly", () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(fixturesDir, "rules-cases.json"), "utf8")) as {
    validPatterns: Array<{ input: string; expected: string }>;
    invalidPatterns: string[];
    siteMatches: Array<{ url: string; mode: Mode; patterns: string[]; expected: "allowed" | "blocked" }>;
  };

  for (const { input, expected } of fixture.validPatterns) {
    assert.equal(normalizeSitePattern(input), expected, `pattern ${input}`);
  }
  for (const invalid of fixture.invalidPatterns) {
    assert.equal(normalizeSitePattern(invalid), null, `should reject ${invalid}`);
  }
  for (const c of fixture.siteMatches) {
    assert.equal(evaluateSiteDecision(c.url, c.mode, c.patterns), c.expected, `url ${c.url}`);
  }

  const parsed = parseSitesText("x.com\n\nhttps://youtube.com/shorts/\n*.bad.com\n");
  assert.deepEqual(parsed.sites, ["x.com", "youtube.com/shorts"]);
  assert.deepEqual(parsed.invalid, ["*.bad.com"]);
});

test("clock helpers compute elapsed, remaining ceil, unlimited time, and snooze", () => {
  const baseState = validateState(JSON.parse(fs.readFileSync(path.join(fixturesDir, "state-v1.json"), "utf8")));
  // accumulatedMs=120_000 (2m), durationMin=25 (1500s), runningSince=1766322420000
  const t = baseState.runningSince! + 1_100; // 1.1s elapsed after runningSince -> 121.1s elapsed -> 1378.9s remaining
  assert.equal(computeElapsedMs(baseState, t), 121_100);
  assert.equal(computeRemainingMs(baseState, t), 1_378_900);
  assert.equal(displayRemainingSec(baseState, t), 1379); // ceil
  assert.equal(formatSessionTimer(baseState, t), "22:59");

  // Unlimited timer formats as +m:ss
  const unlimited: State = {
    ...baseState,
    endsAt: null,
    plan: { ...baseState.plan, config: { ...baseState.plan.config, durationMin: null } },
  };
  assert.equal(displayRemainingSec(unlimited, t), null);
  assert.equal(formatSessionTimer(unlimited, t), "+2:01");

  // Snooze check
  const snoozed: State = { ...baseState, snoozeUntil: t + 60_000 };
  assert.equal(isSnoozed(snoozed, t), true);
  assert.equal(isSnoozed(snoozed, t + 60_000), false);
});

test("seed presets and built-in categories match specification", () => {
  assert.equal(BUILTIN_CATEGORIES.length, 6);
  assert.deepEqual(
    BUILTIN_CATEGORIES.map((c) => c.id),
    ["social", "messaging", "email", "news", "video", "shopping"],
  );

  const morning = SEED_PRESETS.find((p) => p.name === "Morning Journal — 20m");
  assert.ok(morning);
  assert.equal(morning.config.durationMin, 20);
  assert.equal(morning.config.curtain, true);
  assert.equal(morning.config.mode, "block");
  assert.deepEqual(morning.config.categoryIds, ["social", "messaging", "email", "news", "video"]);

  const deepWork = SEED_PRESETS.find((p) => p.name === "Deep Work — 150m");
  assert.ok(deepWork);
  assert.equal(deepWork.config.durationMin, 150);
  assert.equal(deepWork.config.curtain, false);
  assert.deepEqual(deepWork.config.categoryIds, ["social", "messaging", "email", "news", "video"]);

  const morningEff = combineEffectiveRules(morning.config, BUILTIN_CATEGORIES);
  assert.ok(morningEff.apps.includes("com.tinyspeck.slackmacgap"));
  assert.ok(morningEff.apps.includes("com.apple.MobileSMS"));
  assert.ok(morningEff.apps.includes("com.apple.mail"));
  assert.ok(morningEff.sites.includes("x.com"));
  assert.ok(morningEff.sites.includes("youtube.com"));

  const eff = combineEffectiveRules(deepWork.config, BUILTIN_CATEGORIES);
  assert.ok(eff.apps.includes("com.tinyspeck.slackmacgap"));
  assert.ok(eff.apps.includes("com.automattic.beeper.desktop"));
  assert.ok(eff.apps.includes("com.superhuman.electron"));
  assert.ok(eff.apps.includes("app.localmail.v1"));
  assert.ok(eff.sites.includes("x.com"));
  assert.ok(eff.sites.includes("mail.google.com"));
});
