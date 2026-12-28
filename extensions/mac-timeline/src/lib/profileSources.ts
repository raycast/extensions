import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import { userInfo } from "node:os";
import { promisify } from "node:util";
import { migrateProfileData, readProfileData, recordProfiles, Recording } from "./profileChanges";
import { buildProfileEvents } from "./profileEvents";
import type { ProfileStore } from "./profileLock";
import { createProfileLogParser, dateEntries, LogEntry } from "./profileLog";
import { Inventory, parseInventory } from "./profiles";
import { readLines } from "./readLines";
import type { Problem, Timeline } from "./sources";

const run = promisify(execFile);
const PROFILE_LOG = "/Library/Logs/MCXTools.log";

interface ProfileLog {
  entries: LogEntry[];
  skipped: number;
  /** This account may not open the log. */
  denied?: boolean;
}

export interface ProfileInputs {
  readLog: () => Promise<ProfileLog>;
  readInventory: () => Promise<Inventory>;
  now?: Date;
}

/** A Mac without this log has no profile history, and an account may not be allowed to read it. Neither is an error. */
export async function readProfileLog(path = PROFILE_LOG, user = userInfo().username): Promise<ProfileLog> {
  const parser = createProfileLogParser(user);
  try {
    const { mtime } = await stat(path);
    await readLines(path, parser.addLine);
    return parser.finish(mtime);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") return { entries: [], skipped: 0 };
    // stat works without read permission, only opening the file fails.
    // EPERM has other causes than missing read permission, so it stays a problem.
    if (code === "EACCES") return { entries: [], skipped: 0, denied: true };
    throw error;
  }
}

export async function readInventory(): Promise<Inventory> {
  let stdout: string;
  try {
    ({ stdout } = await run("/usr/sbin/system_profiler", ["-json", "SPConfigurationProfileDataType"], {
      maxBuffer: 32 * 1024 * 1024,
      timeout: 15_000,
    }));
  } catch {
    // The original error may carry parts of the output.
    throw new Error("system_profiler failed");
  }
  return parseInventory(stdout);
}

const INPUTS: ProfileInputs = { readLog: readProfileLog, readInventory };

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Profile events from the log, the installed profiles and, if the comparison is on, the stored changes. */
export async function loadProfiles(store: ProfileStore, inputs = INPUTS): Promise<Timeline> {
  const now = inputs.now ?? new Date();
  const problems: Problem[] = [];
  const report = (source: Problem["source"], message: string) => problems.push({ source, message });
  const [log, inventory] = await Promise.all([
    inputs.readLog().catch((error): ProfileLog => {
      report("Profile Log", `Could not be read: ${errorMessage(error)}`);
      return { entries: [], skipped: 0 };
    }),
    inputs.readInventory().catch((error) => {
      report("Installed Profiles", `Could not be read: ${errorMessage(error)}`);
      return undefined;
    }),
  ]);

  let recording: Recording = { added: [], problems: [], recorded: 0 };
  try {
    recording = await recordProfiles(store, inventory, { now });
    // Without write access, what was recorded before is still worth showing.
  } catch (error) {
    report("Profile Comparison", errorMessage(error));
    recording.data = await readProfileData(store).catch(() => undefined);
  }
  recording.problems.forEach((message) => report("Profile Comparison", message));
  if (log.denied) {
    const comparison = recording.data
      ? "Changes and removals noticed by the profile comparison are still shown."
      : "Turn on Compare Profile Settings to notice changes and removals from now on, without the log.";
    const profiles = inventory
      ? "Profiles installed now are still shown with the date of their last installation."
      : "The installed profiles could not be read either.";
    const message = `Your account cannot read the profile log. ${profiles} Earlier installations and removals are missing. ${comparison}`;
    problems.push({ source: "Profile Log", message, note: "profiles" });
  }

  const installed = inventory?.profiles ?? [];
  const dated = dateEntries(log.entries, installed);
  const unreadable = log.skipped + dated.skipped;
  if (unreadable > 0) report("Profile Log", `${unreadable} entries could not be read and are not shown.`);
  if (inventory?.skipped) report("Installed Profiles", `${inventory.skipped} profiles could not be read.`);
  return { events: buildProfileEvents(dated.entries, installed, recording.data?.changes ?? []), problems };
}

/** Turns the comparison on, or records the current state if it already is. */
export async function compareProfilesNow(store: ProfileStore, inputs = INPUTS) {
  const now = inputs.now ?? new Date();
  // Taken before the report, so that data deleted while it is read stays deleted.
  const deletion = await store.deletion();
  // Before the report too, so that old data is rewritten even if the report fails.
  await migrateProfileData(store);
  const inventory = await inputs.readInventory();
  const recording = await recordProfiles(store, inventory, { now, enable: { deletion } });
  if (!recording.data) {
    if (recording.problems.length > 0) {
      throw new Error(`The comparison was not turned on. ${recording.problems.join(" ")}`);
    }
    throw new Error("The stored profile data was deleted in the meantime, so nothing was recorded.");
  }
  return recording;
}

export const countText = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** What a run in the foreground recorded, without hiding what it left out. */
export function describeRecording({ added, recorded, problems }: Recording): string {
  const profiles = countText(recorded, "profile");
  const changes = countText(added.length, "profile change");
  if (problems.length > 0) {
    const found = added.length > 0 ? ` with ${changes}` : "";
    return `Incomplete: ${profiles} recorded${found}. ${problems.join(" ")}`;
  }
  return added.length > 0 ? `Recorded ${changes}` : `Recorded ${profiles}, no changes`;
}

/** The background run: does nothing while the comparison is off. */
export async function recordInBackground(store: ProfileStore, inputs = INPUTS): Promise<void> {
  if (!(await store.read())) return;
  const now = inputs.now ?? new Date();
  await migrateProfileData(store);
  await recordProfiles(store, await inputs.readInventory(), { now });
}
