// Optimize one AI tool (2026-12-23), with Free Disk's own steps: the copies Mint still holds, else a look at
// Optimizable, then that tool's files only. Nothing is deleted. The look is kept for Free Disk's next opening too.

import { homedir } from "node:os";
import { isCompression, presented } from "./mint-panes";
import type { OptimizePresent, OptimizeScan } from "./mint-panes";
import { runMintSurface } from "./mint-cli";
import { agentOf } from "./mint-model";
import { canActOn, copiesToKeep, looksAgain } from "./recent-answer";
import {
  FREE_DISK_ANSWER,
  dropKeptCopies,
  forgetLookRun,
  keepRecent,
  lastRunEnded,
  lookAnswerFile,
  readRecent,
  writtenAt,
} from "./recent-store";
import { copiesLookKey, keptCopies, keptOnOpen } from "./free-disk-list";
import type { CopiesLook, FreeDiskAnswer } from "./free-disk-list";
import { OPTIMIZE_KEY, liveLook, lookRequest, optimizeCopies } from "./free-disk-steps";
import type { Verify } from "./free-disk-steps";
import type { RunOutcome } from "./disk-run";
import { newProgressToken } from "./use-progress";
import { keepLook, keepMeasured, keptLook, recordedGiven } from "./agents-read";
import type { LookedOffer } from "./agents-model";

const KEPT_KEY = `${FREE_DISK_ANSWER}:2`;
const COPIES_KEY = copiesLookKey(KEPT_KEY);

export type AgentCopies = { copies: OptimizeScan; present?: OptimizePresent; at: number };
export type AgentStep =
  | { step: "looking"; token: string; startedAt: number }
  | { step: "optimizing"; token: string; startedAt: number; files: number; items: Map<string, number> };

/** One file or copy Mint offers, as the page counts it. */
export function offeredCopies(answer: Pick<AgentCopies, "copies" | "present">) {
  return presented(answer.copies, answer.present);
}

/** What a look found for each tool. */
export function lookedOffer(answer: AgentCopies, home: string): LookedOffer {
  const back: LookedOffer["back"] = {};
  for (const copy of offeredCopies(answer)) {
    const tool = agentOf(copy.path, home);
    if (!tool || copy.estimatedSavingBytes <= 0) continue;
    const sum = (back[tool] ??= { bytes: 0, files: 0, copies: 0 });
    sum.bytes += copy.estimatedSavingBytes;
    sum.files += 1;
    if (!isCompression(copy)) sum.copies = (sum.copies ?? 0) + copy.estimatedSavingBytes;
  }
  return { at: answer.at, back };
}

/**
 * A look another command made (Free Disk, Get Back Space), kept for AI Agents and Mint Insights: each tool's amount was
 * still Mint's own look's, 7 days old, minutes after Free Disk had looked (the walk of 12-31).
 */
export function keepLookOf(answer: AgentCopies, home = homedir()): void {
  if ((keptLook()?.at ?? 0) < answer.at) keepLook(lookedOffer(answer, home));
}

/** The same once that command has optimized: what the look offered, less the files that went (`RunOutcome.done`). */
export function keepLookAfter(answer: AgentCopies, done: string[], home = homedir()): void {
  const gone = new Set(done);
  const items = answer.copies.items.filter((copy) => !gone.has(copy.id));
  keepLook(lookedOffer({ ...answer, copies: { ...answer.copies, items } }, home));
}

/** The copies Mint still holds from Free Disk or an earlier look, else a look now (followed when one already runs). */
async function copiesNow(
  cli: string,
  said: (step: AgentStep) => void,
  verify?: Verify,
  again = false,
): Promise<AgentCopies> {
  const now = Date.now();
  const kept = keptOnOpen(readRecent<FreeDiskAnswer>(KEPT_KEY), lastRunEnded(), undefined, now);
  const held = keptCopies({
    kept: kept && !looksAgain(kept, now) ? kept : undefined,
    alone: readRecent<CopiesLook>(COPIES_KEY),
    now,
  });
  if (!again && held && canActOn({ at: held.at }, now)) return held;
  const live = liveLook("copies");
  const token = live?.token ?? newProgressToken();
  said({ step: "looking", token, startedAt: live?.startedAt ?? now });
  try {
    const copies = await lookRequest<OptimizeScan>(
      "copies",
      cli,
      token,
      { action: "disk.optimize.scan", progressToken: token, includeCompressions: true },
      OPTIMIZE_KEY,
      verify,
    );
    const at = writtenAt(lookAnswerFile(token)) ?? Date.now();
    let present: OptimizePresent | undefined;
    try {
      // Against Mint's last Scan: a file under a row Free Disk clears whole is that row's.
      present = await runMintSurface<OptimizePresent>(
        cli,
        { action: "disk.optimize.present", sessionID: copies.sessionID },
        60_000,
        undefined,
        verify,
      );
    } catch {
      // Free Disk goes on without it, as here: every file is offered.
    }
    const alone = copiesToKeep({ at, scanned: false, copies, present, partitioned: true, copiesSpent: false });
    if (alone) {
      dropKeptCopies();
      keepRecent(COPIES_KEY, alone);
    }
    return { copies, present, at };
  } finally {
    forgetLookRun("copies", token);
  }
}

/** "looked": nothing was optimized, since only a look was asked for or it found none of this tool's files. */
export type AgentRunEnd = { status: "looked"; bytes: number } | { status: "ran"; outcome: RunOutcome; whole: boolean };

/** ↵ on a tool: its files, optimized; `lookOnly`, only what can come back is found, for every tool at once. */
export async function optimizeAgent(input: {
  cli: string;
  tool: string;
  home: string;
  lookOnly?: boolean;
  said: (step: AgentStep) => void;
  verify?: Verify;
}): Promise<AgentRunEnd> {
  const { cli, tool, home, lookOnly, said, verify } = input;
  const answer = await copiesNow(cli, said, verify, lookOnly);
  const looked = lookedOffer(answer, home);
  keepLook(looked);
  const chosen = offeredCopies(answer).filter(
    (copy) => copy.estimatedSavingBytes > 0 && agentOf(copy.path, home) === tool,
  );
  if (lookOnly || !chosen.length) {
    const all = Object.values(looked.back).reduce((sum, { bytes }) => sum + bytes, 0);
    return { status: "looked", bytes: lookOnly ? all : 0 };
  }
  const token = newProgressToken();
  const recorded = await recordedGiven(tool);
  const items = new Map(chosen.map((copy) => [copy.id, copy.estimatedSavingBytes]));
  said({ step: "optimizing", token, startedAt: Date.now(), files: chosen.length, items });
  const outcome = await optimizeCopies(
    {
      cli,
      copies: answer.copies,
      present: answer.present,
      itemIDs: chosen.map((copy) => copy.id),
      progressToken: token,
      copiesKey: COPIES_KEY,
    },
    { verify },
  );
  if (outcome.receipt.bytes > 0) keepMeasured(tool, outcome.receipt.bytes, recorded, await recordedGiven(tool));
  // What this look offered, less what went: the page and the widget say the rest until Mint looks again.
  const done = new Set(outcome.done);
  const left = chosen.filter((copy) => !done.has(copy.id));
  keepLook({
    at: Math.max(looked.at, keptLook()?.at ?? 0),
    back: {
      ...looked.back,
      [tool]: {
        bytes: left.reduce((sum, copy) => sum + copy.estimatedSavingBytes, 0),
        files: left.length,
        copies: left.reduce((sum, copy) => (isCompression(copy) ? sum : sum + copy.estimatedSavingBytes), 0),
      },
    },
  });
  return { status: "ran", outcome, whole: left.length === 0 };
}
