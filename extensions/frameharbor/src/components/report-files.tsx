import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import type { Cli } from "../cli/client";
import type { Report, ReportFile } from "../cli/documents";
import { formatBytes, formatCount, oneLine, placeName } from "../lib/format";
import { failuresFirst, fileStatus, searchFiles } from "../lib/history";
import type { FileStatus } from "../lib/history";
import { KINDS } from "../lib/kinds";
import { ErrorView } from "./error-view";

// A card can hold tens of thousands of files, too many rows for Raycast to render at once.
const PAGE_SIZE = 100;

const STATUSES: Record<FileStatus, { label: string; color: Color }> = {
  failed: { label: "Failed", color: Color.Red },
  verified: { label: "Verified", color: Color.Green },
  existing: { label: "Already There", color: Color.SecondaryText },
};

export function ReportFiles({ cli, jobId }: { cli: Cli; jobId: string }) {
  const { data: report, error, isLoading, revalidate } = usePromise(cli.report, [jobId], { onError: () => undefined });
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const files = useMemo(() => searchFiles(failuresFirst(report?.files ?? []), query), [report, query]);

  if (error) return <ErrorView error={error} onRetry={revalidate} />;

  return (
    <List
      isLoading={isLoading}
      navigationTitle={report ? `Files from ${oneLine(report.source.name)}` : "Files"}
      searchBarPlaceholder="Search by name, kind or status"
      filtering={false}
      onSearchTextChange={(text) => {
        setQuery(text);
        setVisible(PAGE_SIZE);
      }}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: visible < files.length,
        onLoadMore: () => setVisible((current) => current + PAGE_SIZE),
      }}
    >
      <List.EmptyView icon={Icon.Document} title={isLoading ? "Loading files…" : "No matching files"} />
      {report && (
        <List.Section title={formatCount(files.length, "file")}>
          {files.slice(0, visible).map((file) => (
            <FileRow key={file.path} file={file} destinations={report.destinations} />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function FileRow({ file, destinations }: { file: ReportFile; destinations: Report["destinations"] }) {
  const slash = file.path.lastIndexOf("/");
  const status = STATUSES[fileStatus(file)];
  const failure = file.copies.find((copy) => copy.error)?.error;
  const copies = file.copies.flatMap((copy) => {
    const root = destinations[copy.destination]?.path;
    return root && copy.status !== "failed" ? [{ place: placeName(root), path: `${root}/${copy.to}` }] : [];
  });

  return (
    <List.Item
      icon={{ source: KINDS[file.kind].icon, tintColor: KINDS[file.kind].color }}
      title={oneLine(file.path.slice(slash + 1))}
      subtitle={oneLine(failure ?? file.path.slice(0, Math.max(slash, 0)))}
      accessories={[{ text: formatBytes(file.bytes) }, { tag: { value: status.label, color: status.color } }]}
      quickLook={copies[0] && { path: copies[0].path, name: oneLine(file.path.slice(slash + 1)) }}
      actions={
        <ActionPanel>
          {copies.map(({ place, path }) => (
            <Action.ShowInFinder
              key={path}
              path={path}
              title={copies.length > 1 ? `Show in Finder on ${place}` : "Show in Finder"}
            />
          ))}
          {copies.length > 0 && <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />}
          <Action.CopyToClipboard
            title="Copy Card Path"
            content={file.path}
            shortcut={Keyboard.Shortcut.Common.CopyPath}
          />
          {failure && <Action.CopyToClipboard title="Copy Error" content={failure} />}
          {file.hash && <Action.CopyToClipboard title="Copy BLAKE3 Hash" content={file.hash} />}
        </ActionPanel>
      }
    />
  );
}
