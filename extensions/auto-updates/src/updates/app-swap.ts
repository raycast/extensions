import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { run } from "./system";

const ABANDONED_AFTER_MS = 10 * 60_000;
const PREVIOUS = "previous.app";

interface Claim {
  path: string;
  inode: number;
  staged: string;
}

function isAlreadyClaimed(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}

function isHeld(claim: Claim): boolean {
  return statSync(claim.path, { throwIfNoEntry: false })?.ino === claim.inode;
}

async function release(claimPath: string, appPath: string): Promise<void> {
  const previous = join(claimPath, PREVIOUS);
  if (!existsSync(appPath) && existsSync(previous)) renameSync(previous, appPath);
  const released = `${claimPath}-${randomUUID()}`;
  renameSync(claimPath, released);
  await rm(released, { recursive: true, force: true });
}

async function claimApp(appPath: string): Promise<Claim> {
  const path = join(dirname(appPath), `.${basename(appPath)}.updating`);
  try {
    mkdirSync(path);
  } catch (error) {
    if (!isAlreadyClaimed(error)) throw error;
    if (Date.now() - statSync(path).mtimeMs < ABANDONED_AFTER_MS) {
      throw new Error(`${basename(appPath, ".app")} is already being updated`, { cause: error });
    }
    await release(path, appPath);
    mkdirSync(path);
  }
  return { path, inode: statSync(path).ino, staged: join(path, `${randomUUID()}.app`) };
}

export async function whileClaimed<Result>(
  appPath: string,
  action: (claim: Claim) => Promise<Result>,
): Promise<Result> {
  const claim = await claimApp(appPath);
  try {
    return await action(claim);
  } finally {
    if (isHeld(claim)) await release(claim.path, appPath);
  }
}

export async function stageApp(replacementPath: string, claim: Claim): Promise<void> {
  await run("/usr/bin/ditto", [replacementPath, claim.staged]);
}

export function swapInStagedApp(appPath: string, claim: Claim): void {
  if (!isHeld(claim)) throw new Error(`${basename(appPath, ".app")} was taken over by another update`);
  const previous = join(claim.path, PREVIOUS);
  renameSync(appPath, previous);
  try {
    renameSync(claim.staged, appPath);
  } catch (error) {
    renameSync(previous, appPath);
    throw error;
  }
}
