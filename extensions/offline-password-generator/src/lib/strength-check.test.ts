import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyzePassword,
  COMPOSITION_NOTE,
  createStrengthSession,
  PASSWORD_TOO_LONG,
  publishAnalysis,
  STRENGTH_CHECK_ERROR,
} from "./strength-check";

test("scores patterns without exposing analyzer secrets", () => {
  const common = analyzePassword("password");
  assert.equal(common.status, "ready");
  if (common.status === "ready") {
    assert.equal(common.report.score <= 1, true);
    assert.equal(common.report.patterns.includes("Dictionary word"), true);
    assert.equal(JSON.stringify(common).includes("password"), false);
    assert.equal(JSON.stringify(common).includes("token"), false);
    assert.equal(common.report.compositionNote, COMPOSITION_NOTE);
    assert.match(common.report.guessingResistance, /10,000 guesses per second/);
    assert.match(common.report.guessingResistance, /slow offline hash/);
  }

  const keyboard = analyzePassword("tgbnhyujm");
  assert.equal(keyboard.status, "ready");
  if (keyboard.status === "ready") {
    assert.equal(keyboard.report.patterns.includes("Keyboard pattern"), true);
    assert.equal(JSON.stringify(keyboard).includes("tgbnhyujm"), false);
  }

  const repeated = analyzePassword("aaaaaaa");
  assert.equal(repeated.status, "ready");
  if (repeated.status === "ready") {
    assert.equal(repeated.report.patterns.includes("Repeated characters"), true);
  }

  const sequence = analyzePassword("abcdef");
  assert.equal(sequence.status, "ready");
  if (sequence.status === "ready") {
    assert.equal(sequence.report.patterns.includes("Sequence"), true);
  }

  const mixed = analyzePassword("V7m!qR2#kL9$pX4w");
  assert.equal(mixed.status, "ready");
  if (mixed.status === "ready") {
    assert.equal(mixed.report.score >= 3, true);
    assert.equal("entropyBits" in mixed.report, false);
  }
});

test("rejects long input instead of truncating it", () => {
  const password = `${"a".repeat(256)}Z-unique-tail`;
  const result = analyzePassword(password);
  assert.deepEqual(result, { status: "too-long", message: PASSWORD_TOO_LONG });
  assert.equal(JSON.stringify(result).includes("unique-tail"), false);
  assert.equal(JSON.stringify(result).includes("score"), false);
});

test("does not read the clipboard until paste, and a cleared password stays cleared", async () => {
  let resolveRead: (value: string) => void = () => undefined;
  const session = createStrengthSession({
    readText: () =>
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
  });
  assert.equal(session.reads, 0);
  assert.equal(session.password, "");
  const pending = session.paste();
  assert.equal(session.reads, 1);
  const token = session.generation;
  session.clear();
  resolveRead("clipboard-secret");
  assert.equal(await pending, "stale");
  assert.equal(session.password, "");
  assert.equal(session.setPassword("clipboard-secret", token), false);
  assert.equal(publishAnalysis(token, session.generation, "clipboard-secret"), null);
  assert.equal(session.password.includes("clipboard-secret"), false);
});

test("analyzer failures omit the entered password", () => {
  const secret = "explosion-secret";
  const result = analyzePassword(secret, () => {
    throw new Error(secret);
  });
  assert.deepEqual(result, { status: "error", message: STRENGTH_CHECK_ERROR });
  assert.equal(JSON.stringify(result).includes(secret), false);
});

test("composition counts do not invent a strength score", () => {
  const result = analyzePassword("aA1!");
  assert.equal(result.status, "ready");
  if (result.status === "ready") {
    assert.deepEqual(result.report.composition, { uppercase: 1, lowercase: 1, digits: 1, symbols: 1, other: 0 });
    assert.equal(result.report.compositionNote, COMPOSITION_NOTE);
  }
  assert.equal(analyzePassword("").status, "empty");
});
