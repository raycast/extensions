// SPDX-License-Identifier: MIT
/*!
MIT License

Copyright (c) 2026 Hermes Labs

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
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
