// Whether Mint's free plan held a run back (2026-11-10, the plan wall): asked after a run failed or left files as they
// were. Without React, so Free Disk's view and Get Back Space, which has no view, ask the same question
// (`plan-wall.tsx` re-exports both for the views).

import { runMintSurface, verifyBeforeRequest } from "./mint-cli";
import { heldForWeek, refusedForPlan } from "./mint-plan";
import type { PlanAccess, PlanGate } from "./mint-plan";

type Verify = (path: string, action: string) => Promise<boolean>;

/**
 * Whether Mint refused a request for the free plan (`refusedForPlan`). Asked
 * after a run failed or left files as they were, so the wall replaces the
 * error only then; when Mint cannot be asked, the error stays.
 */
export async function planRefused(
  cli: string,
  gate: PlanGate = "week",
  verify: Verify = verifyBeforeRequest,
): Promise<boolean> {
  try {
    return refusedForPlan(
      await runMintSurface<PlanAccess>(cli, { action: "access.check" }, 30_000, undefined, verify),
      gate,
    );
  } catch {
    return false;
  }
}

/** Whether the week held back a run Mint answered with files left as they were (`heldForWeek`). */
export async function planHeld(
  cli: string,
  keptBytes: number[],
  verify: Verify = verifyBeforeRequest,
): Promise<boolean> {
  if (keptBytes.length === 0) return false;
  try {
    return heldForWeek(
      await runMintSurface<PlanAccess>(cli, { action: "access.check" }, 30_000, undefined, verify),
      keptBytes,
    );
  } catch {
    return false;
  }
}
