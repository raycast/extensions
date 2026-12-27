/**
 * The system's classes inside Obsidian, as an expression for the scripts sent there: Plainday's
 * global, which holds them by name (`EventLog`, `JumpToDate`, `Schedule`). CustomJS's global held
 * them too until obsidian-pm's OBS-257; no vault runs it now, so it isn't read. Read through
 * `window`, so a vault without Plainday gets undefined rather than a ReferenceError.
 */
export const SYSTEM = "window.plainday";

/**
 * What Open Log Note runs inside Obsidian (see runInObsidian in obsidian.ts): Plainday's own
 * EventLog.openLog, which finds the event's line in its daily note, then opens the log that line
 * links, or makes it: filled in, filed where the line says, and linked from the line. Nothing about
 * the lines or the logs is decided here, so it can't fall behind Plainday (RAY-72). A Plainday from
 * before openLog (obsidian-pm's OBS-122) gets an error saying to update it.
 *
 * Kept apart from obsidian.ts, which needs Raycast, so a test can run it against an in-memory vault
 * with Plainday's real classes (log-script.test.ts).
 */
export const LOG_SCRIPT = String.raw`
const { date, title, start, allDay } = args;
const system = ${SYSTEM};
if (!system) return { error: "Plainday isn't loaded in Obsidian" };
if (typeof system.EventLog?.openLog !== "function")
  return { error: "This vault's Plainday is too old to make event logs: update Plainday in Obsidian" };
return await system.EventLog.openLog({ date, title, start, allDay });
`;

/** The folder a project's or area's logs are kept in, inside its own */
const LOGS_FOLDER = "›logs";

/**
 * What Raycast says once a log is made, naming where it was filed: its project's or area's folder
 * ("Created 2026-09-15 Kickoff call in Acme", for a log in Acme/›logs), or else the folder it's in
 * ("… in Inbox"). A log at the top of the vault has no folder to name.
 */
export function createdLogMessage({ name, path }: { name: string; path: string }): string {
  const folders = path.split("/").slice(0, -1);
  if (folders.length > 1 && folders[folders.length - 1].toLowerCase() === LOGS_FOLDER) folders.pop();
  const place = folders.pop();
  return place ? `Created ${name} in ${place}` : `Created ${name}`;
}
