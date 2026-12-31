import { unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { countOf, failToast, getErrorMessage } from "@chrismessina/raycast-kit";
import { createContext, useContext } from "react";
import { Action, Clipboard, Icon, Keyboard, showInFinder, showToast, Toast } from "@raycast/api";
import { csvFileName, exportTypedSearchCsv, ROWS_PER_FILE, runStamp } from "./csv-export";
import { filterLabel } from "./search-filters";
import { csvSpecFor } from "./typed-search";
import type { SearchFilter } from "./types";

// The active query and dropdown filter, for the export actions on every row.
// `filterType` is undefined when the dropdown is on "All".
export const SearchContext = createContext<{ query: string; filterType?: SearchFilter }>({ query: "" });

// Export the FULL matching set for the active dropdown filter: sequential
// files of up to ROWS_PER_FILE rows in ~/Downloads, or the first
// ROWS_PER_FILE rows on the clipboard. Keyed off the dropdown, not the
// hovered row, and rendered only for a type with a CSV typed search.
export function ExportCsvActions() {
  const { query, filterType } = useContext(SearchContext);
  const spec = csvSpecFor(filterType);
  if (!filterType || !spec) return null;
  const label = filterLabel(filterType);

  function progressHandlers(toast: Toast, verb: string) {
    return {
      onProgress: (fetched: number, total: number) => {
        toast.title = `${verb} ${label}…`;
        toast.message = `${fetched.toLocaleString()} of ${countOf(total, "row")}`;
      },
      onRateLimited: (seconds: number) => {
        toast.message = `Rate limited. Resuming in ${seconds}s…`;
      },
    };
  }

  const save = async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Exporting ${label}…` });
    const dir = join(homedir(), "Downloads");
    const written: string[] = [];
    const stamp = runStamp();
    try {
      if (!query.trim()) throw new Error("Enter a search query first.");
      const result = await exportTypedSearchCsv(query, spec, {
        ...progressHandlers(toast, "Exporting"),
        onChunk: async (chunk) => {
          // Number the parts whenever the export may span files: from the first
          // chunk if the total says so, and always from the second.
          const multi = chunk.index > 1 || chunk.total > ROWS_PER_FILE;
          const path = join(dir, csvFileName(query, spec.fileSlug, stamp, multi ? chunk.index : undefined));
          // "wx": fail rather than overwrite an existing file. The file is
          // ours once created, so a write that fails partway (disk full)
          // removes it instead of leaving a truncated CSV behind.
          try {
            await writeFile(path, chunk.csv, { encoding: "utf8", flag: "wx" });
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") await unlink(path).catch(() => {});
            throw error;
          }
          written.push(path);
        },
      });
      if (result.rows === 0) throw new Error(`No ${label} matched "${query}".`);
      toast.style = Toast.Style.Success;
      toast.title = `Exported ${countOf(result.rows, "row")}`;
      toast.message =
        written.length > 1 ? `${countOf(written.length, "file")} in ~/Downloads` : written[0].replace(homedir(), "~");
      toast.primaryAction = {
        title: "Show in Finder",
        shortcut: { modifiers: ["cmd"], key: "o" },
        onAction: () => showInFinder(written[0]),
      };
      toast.secondaryAction = {
        title: written.length > 1 ? "Copy Paths" : "Copy Path",
        shortcut: Keyboard.Shortcut.Common.CopyPath,
        onAction: async (t) => {
          await Clipboard.copy(written.join("\n"));
          t.message = written.length > 1 ? "Paths copied to clipboard" : "Path copied to clipboard";
        },
      };
    } catch (error) {
      const saved = written.length > 0 ? `Saved ${countOf(written.length, "file")} before it stopped.` : undefined;
      failToast(toast, error, {
        title: "Export Failed",
        // The override replaces the clipboard message too, so the raw error is
        // already in it; the file paths go in copyContext.
        message: saved ? `${getErrorMessage(error)} ${saved}` : undefined,
        copyContext: [`yc tools run ${spec.tool} export`, ...written].join("\n"),
      });
    }
  };

  const copy = async () => {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Copying ${label}…` });
    try {
      if (!query.trim()) throw new Error("Enter a search query first.");
      let copied = 0;
      const result = await exportTypedSearchCsv(query, spec, {
        ...progressHandlers(toast, "Copying"),
        onChunk: async (chunk) => {
          await Clipboard.copy(chunk.csv);
          copied = chunk.rows;
          return false; // one chunk is all the clipboard gets
        },
      });
      if (copied === 0) throw new Error(`No ${label} matched "${query}".`);
      toast.style = Toast.Style.Success;
      toast.title = `Copied ${countOf(copied, "row")} as CSV`;
      toast.message =
        result.total > copied
          ? `First ${copied.toLocaleString()} of ${result.total.toLocaleString()}. Export saves them all.`
          : undefined;
    } catch (error) {
      failToast(toast, error, { title: "Copy Failed", copyContext: `yc tools run ${spec.tool} copy` });
    }
  };

  return (
    <>
      <Action
        title={`Export ${label} as CSV`}
        icon={Icon.Download}
        shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
        onAction={save}
      />
      <Action
        title={`Copy ${label} as CSV`}
        icon={Icon.Clipboard}
        shortcut={Keyboard.Shortcut.Common.Copy}
        onAction={copy}
      />
    </>
  );
}
