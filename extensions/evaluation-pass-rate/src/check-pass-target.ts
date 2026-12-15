// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Hermes Labs
// Adapted from the Evidence Review Windmill example linked in README.md.

export const maxCases = 100_000;

export function checkPassTarget(
  planned: number,
  scored: number,
  passed: number,
  targetPercent: number,
) {
  if (
    ![planned, scored, passed].every(Number.isSafeInteger) ||
    planned < 1 ||
    planned > maxCases ||
    passed < 0 ||
    passed > scored ||
    scored > planned
  ) {
    throw new Error(
      "Use whole counts with 0 ≤ passed ≤ scored ≤ planned ≤ 100,000 and at least one planned case.",
    );
  }

  if (
    !Number.isSafeInteger(targetPercent) ||
    targetPercent < 1 ||
    targetPercent > 100
  ) {
    throw new Error("Use a whole target percentage from 1 to 100.");
  }

  const missingCases = planned - scored;
  const maximumPasses = passed + missingCases;
  const requiredPasses = Math.ceil((planned * targetPercent) / 100);
  let decision: "target_met" | "target_missed" | "unresolved" = "unresolved";

  if (passed >= requiredPasses) {
    decision = "target_met";
  } else if (maximumPasses < requiredPasses) {
    decision = "target_missed";
  }

  return {
    decision,
    coverage: scored / planned,
    missingCases,
    minimumPassRate: passed / planned,
    maximumPassRate: maximumPasses / planned,
    requiredPasses,
    requiredMissingPasses: Math.max(0, requiredPasses - passed),
  };
}
