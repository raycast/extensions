import { SYSTEM } from "./log-script";

/**
 * What ⇧⌘D, ⇧⌘W and ⇧⌘M run inside Obsidian (see runInObsidian in obsidian.ts): opens the day's
 * daily, weekly or monthly note, the one the vault's own Jump to Date would open, and makes it
 * first if it's missing. The vault decides the note: JumpToDate.target reads its Daily notes
 * folder and format, and Notebook Navigator's folders, name patterns, locale and week start.
 * JumpToDate.openNote makes a missing note from its template, as Jump to Date does, and opens it,
 * so Plainday has a record of a note it made and one ⌘Z there takes it back (RAY-84). CalNav keeps
 * no copy of those rules, so it can't fall behind the vault's (RAY-68). It creates without asking,
 * where Jump to Date asks first. A Plainday from before openNote (obsidian-pm's OBS-422) gets an
 * error saying to update it.
 *
 * `args`: { date: "YYYY-MM-DD", kind: "daily" | "weekly" | "monthly", dryRun? }. A dry run returns
 * the note's path and whether it exists, and opens and makes nothing.
 *
 * Kept apart from obsidian.ts, which needs Raycast, so a test can run it against an in-memory vault
 * with the vault's real classes (periodic-script.test.ts).
 */
export const PERIODIC_SCRIPT = String.raw`
const { date, kind, dryRun } = args;
const system = ${SYSTEM};
if (!system) return { error: "Plainday isn't loaded in Obsidian" };
const jump = system.JumpToDate;
const prompt = system.DatePrompt;
if (typeof jump?.target !== "function" || typeof jump?.openNote !== "function"
  || typeof prompt?.result !== "function" || typeof prompt?.weekRules !== "function")
  return { error: "This vault's Plainday is too old to open its daily, weekly and monthly notes: update Plainday in Obsidian" };
const unit = { daily: "day", weekly: "week", monthly: "month" }[kind];
if (!unit) return { error: "No such note kind: " + kind };
const target = jump.target(prompt.result(date, unit), prompt.weekRules());
if (dryRun) return { status: "dry", path: target.path, exists: !!app.vault.getFileByPath(target.path) };
const { file, made } = await jump.openNote(target);
return { status: made ? "created" : "opened", name: file.basename };
`;
