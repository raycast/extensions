import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { run } from "./system";

const ABANDONED_AFTER_MS = 10 * 60_000;
const STAGED = "staged.app";
const PREVIOUS = "previous.app";

function isAlreadyClaimed(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}

async function recoverAbandoned(appPath: string, claim: string): Promise<void> {
  const abandoned = `${claim}-${randomUUID()}`;
  renameSync(claim, abandoned);
  const previous = join(abandoned, PREVIOUS);
  if (!existsSync(appPath) && existsSync(previous)) renameSync(previous, appPath);
  await rm(abandoned, { recursive: true, force: true });
}

async function claimApp(appPath: string): Promise<string> {
  const claim = join(dirname(appPath), `.${basename(appPath)}.updating`);
  try {
    mkdirSync(claim);
  } catch (error) {
    if (!isAlreadyClaimed(error)) throw error;
    if (Date.now() - statSync(claim).mtimeMs < ABANDONED_AFTER_MS) {
      throw new Error(`${basename(appPath, ".app")} is already being updated`, { cause: error });
    }
    await recoverAbandoned(appPath, claim);
    mkdirSync(claim);
  }
  return claim;
}

export async function whileClaimed<Result>(
  appPath: string,
  action: (claim: string) => Promise<Result>,
): Promise<Result> {
  const claim = await claimApp(appPath);
  try {
    return await action(claim);
  } finally {
    if (existsSync(appPath)) await rm(claim, { recursive: true, force: true });
  }
}

export async function stageApp(replacementPath: string, claim: string): Promise<void> {
  await run("/usr/bin/ditto", [replacementPath, join(claim, STAGED)]);
}

export function swapInStagedApp(appPath: string, claim: string): void {
  const previous = join(claim, PREVIOUS);
  renameSync(appPath, previous);
  try {
    renameSync(join(claim, STAGED), appPath);
  } catch (error) {
    renameSync(previous, appPath);
    throw error;
  }
}
