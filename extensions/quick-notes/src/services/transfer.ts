// Import Notes and Export Notes: the work itself, and what the user is told about it.
import { popToRoot, showToast, Toast } from "@raycast/api";
import fs from "node:fs";
import path from "node:path";
import { importMarkdownFiles } from "../lib/edits";
import type { MarkdownFile } from "../lib/edits";
import { newNoteId } from "../lib/ids";
import type { Note } from "../lib/types";
import { exportOnce, isFolderAvailable } from "../storage/folder";
import type { FolderReport } from "../storage/folder";
import { getRandomColor } from "../utils/utils";
import { autoSaveFolder, folderEnv } from "./config";
import { plural, showFailure } from "./feedback";
import { catchUp, change, refreshStore } from "./store";

export const importNotes = async (files: string[]): Promise<void> => {
  const markdownFiles = files.filter((file) => file.toLowerCase().endsWith(".md"));
  if (markdownFiles.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Markdown Files",
      message: "Only .md files can be imported",
    });
    return;
  }

  const read: MarkdownFile[] = [];
  const failed: string[] = [];
  for (const file of markdownFiles) {
    try {
      const content = fs.readFileSync(file, "utf-8");
      read.push({ name: path.basename(file, ".md"), content, createdAt: fs.statSync(file).birthtime });
    } catch {
      failed.push(path.basename(file));
    }
  }

  let imported: Note[] = [];
  let folderProblem: string | undefined;
  if (read.length > 0) {
    try {
      const saved = change((draft) =>
        importMarkdownFiles(draft, read, {
          now: new Date(),
          newId: newNoteId,
          tagColor: () => getRandomColor().name,
        }),
      );
      imported = saved.result;
      folderProblem = await saved.folder;
    } catch (error) {
      await showFailure("Import Failed", error);
      return;
    }
  }

  if (imported.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Import Failed",
      message: `Could not read ${failed.join(", ")}`,
    });
    await popToRoot();
    return;
  }

  const skipped = files.length - markdownFiles.length;
  const warnings = [
    skipped > 0 ? `${skipped} non-markdown file${skipped > 1 ? "s" : ""} skipped` : "",
    failed.length > 0 ? `${failed.length} file${failed.length > 1 ? "s" : ""} could not be read` : "",
    folderProblem ?? "",
  ].filter(Boolean);
  await showToast({
    style: Toast.Style.Success,
    title: `${imported.length} Note${imported.length > 1 ? "s" : ""} Imported`,
    message: warnings.join(", ") || undefined,
  });
  await popToRoot();
};

const realPath = (folder: string): string => {
  try {
    return fs.realpathSync.native(folder);
  } catch {
    return path.resolve(folder);
  }
};

const sameFolder = (a: string, b: string): boolean => {
  const [first, second] = [realPath(a), realPath(b)];
  return first === second || (process.platform !== "linux" && first.toLowerCase() === second.toLowerCase());
};

export const exportNotes = async (folder: string | undefined): Promise<void> => {
  if (refreshStore().notes.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Notes to Export",
      message: "Create a note before exporting",
    });
    return;
  }
  if (!folder || !isFolderAvailable(folder)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Folder Chosen",
      message: "Choose a folder to export your notes to",
    });
    return;
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Exporting Notes…" });
  let report: FolderReport | undefined;
  try {
    // The Auto Save folder is kept up to date the usual way, so that a file with changes
    // that were not synced yet stays as it is. Any other folder is simply written to.
    const autoSave = autoSaveFolder();
    report = autoSave && sameFolder(autoSave, folder) ? await catchUp() : await exportOnce(folderEnv(folder));
  } catch (error) {
    toast.hide();
    await showFailure("Notes Not Exported", error);
    return;
  }

  const problems = report?.problems ?? [];
  if (problems.length > 0) {
    toast.style = Toast.Style.Failure;
    toast.title = `Notes Exported, Except ${plural(problems.length, "File")}`;
    toast.message = problems[0];
    return;
  }
  toast.style = Toast.Style.Success;
  toast.title = "Notes Exported";
  await popToRoot();
};
