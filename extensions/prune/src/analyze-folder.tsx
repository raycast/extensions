import { List } from "@raycast/api";
import { ReviewTrashAction } from "./trash-preview";
import { basename, dirname, relative } from "node:path";
import { FileResult, FolderCommand, ReportList, formatBytes, useReport, type FileEntry } from "./report";

type Report = { root: string; totalBytes: number; entries: FileEntry[]; largeFiles: FileEntry[] };

export default function Command() {
  return (
    <FolderCommand
      title="Analyze Folder"
      description="See what takes up space. No files are deleted."
      open={(folder) => <Results folder={folder} />}
    />
  );
}

function Results({ folder }: { folder: string }) {
  const { data, refresh, ...state } = useReport<Report>(["analyze", "--path", folder, "--top", "25", "--json"]);
  function rows(entries: FileEntry[], root: string) {
    return entries.map((entry) => (
      <FileResult
        key={entry.path}
        entry={entry}
        subtitle={relative(root, dirname(entry.path))}
        review={
          !entry.path.toLowerCase().endsWith(".app") ? (
            <ReviewTrashAction path={entry.path} onMoved={refresh} />
          ) : undefined
        }
      />
    ));
  }
  return (
    <ReportList title={`Prune: ${basename(folder) || folder}`} {...state} empty="No Visible Items With Measurable Size">
      {data && (
        <>
          <List.Section title="Largest Items" subtitle={`${formatBytes(data.totalBytes)} measured`}>
            {rows(data.entries, data.root)}
          </List.Section>
          {data.largeFiles.length > 0 && (
            <List.Section title="Large Files">{rows(data.largeFiles, data.root)}</List.Section>
          )}
        </>
      )}
    </ReportList>
  );
}
