import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { tmpdir } from "node:os";
import type { Credits, Readings, Snapshot } from "./model.mts";

type Limit = { windowDurationMins?: number; usedPercent?: number; resetsAt?: number };
type Bucket = { primary?: Limit | null; secondary?: Limit | null; planType?: string; limitId?: string };
type CreditDetail = { status?: string; expiresAt?: number | null; resetType?: string };
type Report = {
  rateLimits?: Bucket;
  rateLimitsByLimitId?: Record<string, Bucket> | null;
  rateLimitResetCredits?: { availableCount: number; credits?: CreditDetail[] | null } | null;
};
export function parseCodex(payload: Report | undefined, at: number): Snapshot | undefined {
  const quota = payload?.rateLimitsByLimitId?.codex ?? payload?.rateLimits;
  if (!quota || (quota.limitId && quota.limitId !== "codex")) return;
  const readings: Readings = {};
  for (const window of [quota.primary, quota.secondary]) {
    if (!window) continue;
    const { windowDurationMins: minutes, usedPercent: used, resetsAt } = window;
    if (minutes !== 300 && minutes !== 10080) continue;
    if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > 100 || !Number.isSafeInteger(resetsAt))
      continue;
    const end = Number(resetsAt) * 1000;
    if (end <= at || end > at + (minutes + 1) * 60000) continue;
    readings[minutes === 300 ? "gptShort" : "gpt"] = { used: Math.round(used), at, end };
  }
  const summary = payload?.rateLimitResetCredits;
  let credits: Credits | undefined;
  if (summary && Number.isSafeInteger(summary.availableCount) && summary.availableCount >= 0) {
    const count = summary.availableCount;
    const dates = (Array.isArray(summary.credits) ? summary.credits : [])
      .filter((c) => c?.status === "available" && (!c.resetType || c.resetType === "codexRateLimits"))
      .map((c) => c.expiresAt)
      .filter(
        (n): n is number => typeof n === "number" && Number.isSafeInteger(n) && n * 1000 > at && n < 8640000000000,
      );
    credits = count > 0 && dates.length ? { count, end: Math.min(...dates) * 1000 } : { count };
  }
  if (!Object.keys(readings).length && !credits) return;
  const plan = quota.planType === "plus" ? "Plus" : quota.planType === "pro" ? "Pro" : undefined;
  return { at, readings, credits, plan };
}

// No session or model is started. Reduce the read-only response before caching:
// no account identity, balances, reset identifiers or raw messages leave here.
export async function readCodex(binary: string, withCredits: boolean): Promise<Snapshot | undefined> {
  return new Promise((resolve) => {
    const child = spawn(binary, ["app-server", "--stdio"], {
      cwd: tmpdir(),
      stdio: ["pipe", "pipe", "ignore"],
    });
    const input = createInterface({ input: child.stdout });
    let done = false;
    const send = (request: object) => child.stdin.write(JSON.stringify(request) + "\n");
    const timer = setTimeout(() => finish(), 12500);
    function finish(value?: Snapshot) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      input.close();
      child.stdin.end();
      if (child.exitCode === null) child.kill("SIGTERM");
      resolve(value);
    }
    child.on("error", () => finish());
    child.on("close", () => finish());
    child.stdin.on("error", () => finish());
    input.on("line", (line) => {
      if (done) return;
      try {
        const msg = JSON.parse(line);
        if (msg.id === 1 && msg.result) {
          send({ method: "initialized" });
          send({
            id: 2,
            method: "account/rateLimits/read",
            params: { excludeResetCreditDetails: !withCredits },
          });
        } else if (msg.id === 2) finish(parseCodex(msg.result, Date.now()));
        else if (msg.id === 1 && msg.error) finish();
      } catch {
        /* Ignore unrelated non-protocol lines. */
      }
    });
    send({
      id: 1,
      method: "initialize",
      params: { clientInfo: { name: "local_reset_times", title: "Usage and Resets", version: "1.0" } },
    });
  });
}
