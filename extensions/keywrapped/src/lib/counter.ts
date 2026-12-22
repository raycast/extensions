// Switches the background counter on and off. The counter is the Swift package in
// swift/keywrapped-counter. It ends when Raycast quits, when counting is switched off and when the
// extension is removed. Every command makes sure that it runs, and the menu bar does so each minute.
import { environment } from "@raycast/api";
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { startCounter, stopCounter } from "swift:../../swift/keywrapped-counter";
import { DATA, DB, isDemo } from "./data";

/** Exists while counting is switched on. The counter stops within a second once it is gone. */
const MARKER = join(environment.supportPath, "counting");

export type Status = { state: "ok" | "off" | "needs-permission" } | { state: "problem"; detail: string };

async function run(askForPermission: boolean): Promise<Status> {
  try {
    const answer = await startCounter(DB, MARKER, askForPermission);
    return { state: answer === "running" ? "ok" : "needs-permission" };
  } catch (e) {
    return { state: "problem", detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Starts the counter again if it is switched on but not running, for example after a login. */
export async function keepCounting(): Promise<Status> {
  if (isDemo()) return { state: "ok" };
  return existsSync(MARKER) ? run(false) : { state: "off" };
}

/** Switches counting on, keeping any counts that are already there. */
export async function startCounting(): Promise<Status> {
  mkdirSync(DATA, { recursive: true, mode: 0o700 });
  chmodSync(DATA, 0o700);
  closeSync(openSync(DB, "a", 0o600));
  chmodSync(DB, 0o600);
  mkdirSync(environment.supportPath, { recursive: true });
  writeFileSync(MARKER, "");
  return run(true);
}

/** Switches counting off. The counts and the PDFs stay. */
export async function stopCounting() {
  rmSync(MARKER, { force: true });
  await stopCounter(DB);
}
