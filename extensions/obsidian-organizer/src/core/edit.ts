import { execFile } from "node:child_process";
import { access, chmod, copyFile, lstat, mkdtemp, open, rename, rm } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import {
  blockIdStart,
  dateMarks,
  hardBreak,
  marks,
  outsideLinks,
  parseNote,
  validDate,
  type Task,
  type DateField,
} from "./markdown.ts";
import { checkedPath, notePath, readSettings, readSource, type Settings } from "./vault.ts";
import { localDate } from "./browser.ts";

export type Changes = {
  description?: string;
  priority?: number;
  due?: string | null;
  scheduled?: string | null;
  start?: string | null;
};
export type Edit = Changes | "complete" | "cancel" | "reopen";
export class EditError extends Error {}
const conflict = "The note changed. Review the refreshed task before editing again.";
const unsupported = "This task needs Obsidian. No changes were made.";
export function patchLine(task: Task, edit: Edit, config: Settings, today = localDate()) {
  if (task.unsafe || task.revision !== config.revision) throw new EditError(unsupported);
  const patches: { start: number; end: number; value: string }[] = [];
  let appended = "";
  function change(key: DateField | "priority", value: string) {
    const span = task.spans[key];
    if (span) {
      const start = !value && task.raw[span.start - 1] === " " ? span.start - 1 : span.start;
      patches.push({ start, end: span.end, value });
    } else if (value) appended += " " + value;
  }
  if (typeof edit === "string") {
    const closed = task.status === "DONE" || task.status === "CANCELLED";
    if (closed !== (edit === "reopen")) throw new EditError(unsupported);
    const symbol = edit === "complete" ? "x" : edit === "cancel" ? "-" : " ";
    const index = task.raw.indexOf("[", 0) + 1;
    patches.push({
      start: index,
      end: index + task.symbol.length,
      value: symbol,
    });
    if (closed) change(task.status === "DONE" ? "done" : "canceled", "");
    else if (edit === "complete" && config.done) change("done", `✅ ${today}`);
    else if (edit === "cancel" && config.canceled) change("canceled", `❌ ${today}`);
  } else {
    if (edit.description !== undefined && edit.description !== task.description) {
      const value = edit.description.trim();
      if (!value || /[\r\n\0]/.test(edit.description)) throw new EditError("Enter a single line of text.");
      const visible = outsideLinks(value);
      if (visible === undefined || hardBreak(value)) throw new EditError(unsupported);
      if (
        /\[\w+::/u.test(value) ||
        blockIdStart(value) >= 0 ||
        /🔁|🏁|📅|📆|🗓|🛫|⏳|➕|✅|❌|🔺|⏫|🔼|🔽|⏬|🆔|⛔/u.test(visible)
      )
        throw new EditError("Use the date and priority fields. Edit task IDs and other metadata in Obsidian.");
      patches.push({
        start: task.offset,
        end: task.offset + task.description.length,
        value,
      });
    }
    if (edit.priority !== undefined && edit.priority !== task.priority) {
      if (!Number.isInteger(edit.priority) || marks[edit.priority] === undefined)
        throw new EditError("Invalid priority.");
      change("priority", marks[edit.priority]);
    }
    for (const key of ["start", "scheduled", "due"] as const) {
      const date = edit[key];
      if (date === undefined || date === task.dates[key]) continue;
      if (date !== null && !validDate(date)) throw new EditError("Invalid date.");
      change(key, date ? `${dateMarks[key]} ${date}` : "");
    }
  }
  let output = task.raw;
  for (const { start, end, value } of patches.sort((a, b) => b.start - a.start))
    output = output.slice(0, start) + value + output.slice(end);
  if (appended) {
    const block = blockIdStart(output);
    let at = block < 0 ? output.length : block;
    while (at && (output[at - 1] === " " || output[at - 1] === "\t")) at--;
    output = output.slice(0, at) + appended + output.slice(at);
  }
  // The full note established the container. Check just the edited item here;
  // without its parent a nested item could look like indented code.
  const parsed = parseNote(task.path, task.version, output.replace(/^[\uFEFF \t>]+/, ""), config)[0];
  if (!parsed || parsed.unsafe) throw new EditError(unsupported);
  return output;
}

const pending = new Set<string>();
export async function saveTask(root: string, selected: Task, edit: Edit) {
  if (!notePath(selected.path)) throw new EditError(unsupported);
  const file = join(root, selected.path);
  if (pending.has(file)) throw new EditError("A save is already in progress.");
  pending.add(file);
  let stage: string | undefined;
  try {
    const initial = await readSource(root, selected.path);
    const config = await readSettings(root);
    if (initial.version !== selected.version || selected.revision !== config.revision) throw new EditError(conflict);
    const target = parseNote(selected.path, initial.version, initial.text, config).find(
      (t) => t.line === selected.line,
    );
    if (!target || target.raw !== selected.raw) throw new EditError(conflict);
    const replacement = patchLine(target, edit, config);
    if (replacement === target.raw) return replacement;
    if (initial.stat.nlink !== 1 || !(initial.stat.mode & 0o222)) throw new EditError(unsupported);
    await access(file, constants.W_OK);
    const lines = initial.text.split("\n");
    lines[target.line] = replacement + (lines[target.line].endsWith("\r") ? "\r" : "");
    const text = lines.join("\n");
    stage = await mkdtemp(join(dirname(file), ".organizer-"));
    const temp = join(stage, "note.tmp");
    // Keep macOS ACLs, extended attributes and permissions in the same vault.
    if (process.platform === "darwin") await promisify(execFile)("/bin/cp", ["-pP", file, temp]);
    else await copyFile(file, temp, constants.COPYFILE_EXCL);
    const handle = await open(temp, constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_TRUNC);
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await chmod(temp, initial.stat.mode & 0o777);
    const stat = await lstat(temp);
    if (stat.uid !== initial.stat.uid || stat.gid !== initial.stat.gid || stat.mode !== initial.stat.mode)
      throw new EditError(unsupported);
    if (
      (await readSettings(root)).revision !== config.revision ||
      (await readSource(root, target.path)).version !== initial.version
    )
      throw new EditError(conflict);
    await rename(temp, await checkedPath(root, target.path));
    if ((await readSource(root, target.path)).text !== text)
      throw new EditError("Save could not be verified. Review the note in Obsidian.");
    return replacement;
  } catch (error) {
    if (error instanceof EditError) throw error;
    throw new EditError("Could not verify the save. Check the note and folder permissions.");
  } finally {
    pending.delete(file);
    if (stage)
      await rm(stage, { force: true, recursive: true }).catch(() => {
        throw new EditError("Check the vault for an unfinished save.");
      });
  }
}
