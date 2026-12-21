import { Action, ActionPanel, Icon, List, open } from "@raycast/api";
import { useState } from "react";
import { ReviewTrashAction } from "./trash-preview";
import { FileResult, ReportList, formatBytes, useReport, type FileEntry } from "./report";

type Entry = FileEntry & { name: string; kind?: string; canReveal: boolean; canTrash: boolean };
type Section = { id: string; count: number; bytes: number; entries: Entry[] };
type Report = { candidateBytes: number; access: "limited" | "checked" | "unknown" | "scope-only"; sections: Section[] };

const labels: Record<string, string> = {
  projects: "Project Dependencies & Build Output",
  xcode: "Xcode",
  docker: "Docker",
  packages: "Package Caches",
  caches: "App Caches",
  messengers: "Messenger Caches",
  logs: "Logs",
  downloads: "Downloads",
  backups: "Device Backups",
  mail: "Mail Attachments",
  messages: "Message Attachments",
  installers: "macOS Installers",
  system: "System Data",
  "report-only": "Report Only",
};

export default function Command() {
  return <ScanReport title="Scan Mac" />;
}

export function ScanReport({ title, groups = [], folder }: { title: string; groups?: string[]; folder?: string }) {
  const { data, refresh, ...state } = useReport<Report>([
    "scan",
    ...groups,
    ...(folder ? ["--root", folder] : []),
    "--top",
    "25",
    "--json",
  ]);
  return (
    <ReportList title={title} {...state} empty="No Cleanup Candidates Found">
      {data && (
        <>
          {data.access === "limited" && (
            <List.Section title="Scan Coverage">
              <List.Item
                title="Partial Scan"
                subtitle="macOS blocked access to protected locations"
                icon={Icon.ExclamationMark}
                actions={
                  <ActionPanel>
                    <Action
                      title="Open Full Disk Access Settings"
                      icon={Icon.Gear}
                      onAction={() => open("x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles")}
                    />
                    <Action title="Scan Again" icon={Icon.ArrowClockwise} onAction={refresh} />
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
          <List.Section
            title={formatBytes(data.candidateBytes) + " in Cleanup Candidates"}
            subtitle="Only accessible items are listed"
          >
            {data.sections
              .filter((s) => s.id !== "report-only")
              .map((section) => (
                <GroupRow key={section.id} section={section} refresh={refresh} />
              ))}
          </List.Section>
          {data.sections.some((s) => s.id === "report-only") && (
            <List.Section title="Report Only" subtitle="Not included in cleanup">
              {data.sections
                .filter((s) => s.id === "report-only")
                .map((section) => (
                  <GroupRow key={section.id} section={section} refresh={refresh} />
                ))}
            </List.Section>
          )}
        </>
      )}
    </ReportList>
  );
}

function GroupRow({ section, refresh }: { section: Section; refresh: () => void }) {
  return (
    <List.Item
      title={labels[section.id] ?? section.id}
      icon={Icon.Folder}
      subtitle={section.count + (section.count === 1 ? " item" : " items")}
      accessories={[{ text: formatBytes(section.bytes) }]}
      actions={
        <ActionPanel>
          <Action.Push
            title="Review Items"
            icon={Icon.List}
            target={<Items section={section} refreshScan={refresh} />}
          />
        </ActionPanel>
      }
    />
  );
}

function Items({ section, refreshScan }: { section: Section; refreshScan: () => void }) {
  const [movedPaths, setMovedPaths] = useState<string[]>([]);
  const entries = section.entries.filter((entry) => !movedPaths.includes(entry.path));
  const title = labels[section.id] ?? section.id;
  return (
    <List navigationTitle={title} searchBarPlaceholder="Filter items">
      <List.Section title={title} subtitle={`Showing ${entries.length} of ${section.count}`}>
        {entries.map((entry, i) => (
          <FileResult
            key={`${entry.path}-${i}`}
            entry={entry}
            name={entry.name}
            subtitle={entry.kind ? entry.kind + " · " + entry.path : entry.path}
            reveal={entry.canReveal}
            review={
              entry.canTrash ? (
                <ReviewTrashAction
                  path={entry.path}
                  onMoved={() => {
                    setMovedPaths((paths) => [...paths, entry.path]);
                    refreshScan();
                  }}
                />
              ) : undefined
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
