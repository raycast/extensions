import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  showInFinder,
  showToast,
  Toast,
  confirmAlert,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { readFile, writeFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";
import { useState } from "react";
import { exportFileName, importStore, serializeExport, type MergeCounts, type MergeMode } from "../core/transfer";
import { loadStore, saveStore } from "../storage";

/**
 * JSON import/export actions. These are shared by
 * Search Macros and Manage Devices so the same store can be moved from either view. `revalidate`
 * refreshes the host list after an import changes the saved store.
 */
export function TransferActions({ revalidate }: { revalidate: () => void }) {
  return (
    <ActionPanel.Section title="Transfer">
      <Action title="Export to File" icon={Icon.Download} onAction={exportToFile} />
      <Action title="Copy JSON" icon={Icon.CopyClipboard} onAction={copyJson} />
      <Action.Push
        title="Import from File"
        icon={Icon.Upload}
        target={<ImportForm mode="merge" revalidate={revalidate} />}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
      <Action.Push
        title="Replace All from File"
        icon={Icon.ExclamationMark}
        target={<ImportForm mode="replace" revalidate={revalidate} />}
      />
    </ActionPanel.Section>
  );
}

/**
 * Copies the whole store as export JSON. A plain action (not Action.CopyToClipboard) because the
 * store is loaded asynchronously on click, so it always reflects what is currently saved.
 */
async function copyJson() {
  try {
    const store = await loadStore();
    await Clipboard.copy(serializeExport(store));
    await showToast({ style: Toast.Style.Success, title: "Copied JSON to clipboard" });
  } catch (error) {
    await showFailureToast(error, { title: "Copy failed" });
  }
}

/** How many suffixed names to try before giving up, so a broken folder cannot loop forever. */
const MAX_EXPORT_ATTEMPTS = 20;

/**
 * Writes the store to ~/Downloads with a timestamped filename and reveals it in Finder. The write is
 * exclusive (`wx`), so an existing file is never overwritten: a clash retries with the next suffix.
 */
async function exportToFile() {
  try {
    const store = await loadStore();
    const path = await writeNewFile(join(homedir(), "Downloads"), new Date(), serializeExport(store));
    await showInFinder(path);
    await showToast({ style: Toast.Style.Success, title: "Exported", message: path });
  } catch (error) {
    await showFailureToast(error, { title: "Export failed" });
  }
}

async function writeNewFile(folder: string, date: Date, contents: string): Promise<string> {
  for (let attempt = 1; attempt <= MAX_EXPORT_ATTEMPTS; attempt++) {
    const path = join(folder, exportFileName(date, attempt));
    try {
      await writeFile(path, contents, { encoding: "utf8", flag: "wx" });
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  throw new Error(`Could not find a free file name in ${folder}`);
}

function describeCounts(counts: MergeCounts): string {
  return `${counts.devices} device${counts.devices === 1 ? "" : "s"}, ${counts.presets} macro${
    counts.presets === 1 ? "" : "s"
  }`;
}

/**
 * A one-file picker that imports (merge) or replaces the store. The chosen file is parsed and
 * validated in depth before anything is written, confirmed with counts (replace is a destructive
 * confirm), then merged, saved, and the host list revalidated.
 */
function ImportForm({ mode, revalidate }: { mode: MergeMode; revalidate: () => void }) {
  const { pop } = useNavigation();
  const [files, setFiles] = useState<string[]>([]);

  async function onSubmit() {
    const [path] = files;
    if (!path) {
      await showFailureToast(new Error("Choose a file to import"), { title: "Nothing selected" });
      return;
    }
    try {
      const raw = await readFile(path, "utf8");
      const { store, counts } = importStore(raw, await loadStore(), mode);

      const confirmed =
        mode === "replace"
          ? await confirmAlert({
              title: "Replace everything?",
              message: `This replaces all your devices and macros with ${describeCounts(counts)}. This cannot be undone.`,
              primaryAction: { title: "Replace All", style: Alert.ActionStyle.Destructive },
            })
          : await confirmAlert({
              title: "Import this file?",
              message: `Merge in ${describeCounts(counts)}. Saved devices and macros that also appear in the file are updated.`,
              primaryAction: { title: "Import" },
            });
      if (!confirmed) return;

      await saveStore(store);
      await showToast({
        style: Toast.Style.Success,
        title: mode === "replace" ? "Replaced" : "Imported",
        message: describeCounts(counts),
      });
      revalidate();
      pop();
    } catch (error) {
      await showFailureToast(error, { title: "Import failed" });
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "replace" ? "Replace All" : "Import"}
            icon={mode === "replace" ? Icon.ExclamationMark : Icon.Upload}
            onSubmit={onSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={mode === "replace" ? "Replace All" : "Import"}
        text={
          mode === "replace"
            ? "Pick a MIDI Macros export to replace all your devices and macros."
            : "Pick a MIDI Macros export to merge in. Saved devices and macros that also appear in the file are updated."
        }
      />
      <Form.FilePicker id="file" title="File" allowMultipleSelection={false} value={files} onChange={setFiles} />
    </Form>
  );
}
