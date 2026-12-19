import { ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { BrelloActions } from "./components/BrelloActions";
import { FileItem } from "./components/FileItem";
import { ProblemView } from "./components/ProblemView";
import { Folder, ShutFoldersSection, useShutFolders } from "./components/ShutFolders";
import { helper, size } from "./lib/brello";
import { problemOf, readers } from "./lib/helper";

const FOLDERS: Folder[] = ["Desktop", "Documents", "Downloads"];

export default function CleanUp() {
  const { shut, recheck: recheckFolders } = useShutFolders(FOLDERS);
  const { data, error, isLoading, revalidate } = useCachedPromise(() => readers.cleanUp(helper()), [], {
    keepPreviousData: true,
  });

  const recheck = () => {
    recheckFolders();
    revalidate();
  };

  if (error && !data) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;

  const findings = data ?? [];
  const total = findings.reduce((sum, finding) => sum + finding.bytes, 0);
  const items = findings.reduce((sum, finding) => sum + finding.count, 0);
  const partial = findings.some((finding) => finding.partial);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter what Clean up found">
      {!isLoading && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="Nothing to Free"
          description="Brello's Clean up found no large files, forgotten downloads, old screenshots, old installers, big old videos or unused apps."
        />
      )}
      {findings.length > 0 && (
        <List.Section title={`${size(total)} Could Be Freed${partial ? " So Far" : ""}`}>
          <List.Item
            icon={Icon.HardDrive}
            title={`${items} ${items === 1 ? "item" : "items"} in ${findings.length} ${findings.length === 1 ? "list" : "lists"}`}
            subtitle="Review and remove them in Brello"
            actions={
              <ActionPanel>
                <BrelloActions openTitle="Review in Brello" onReload={revalidate} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <ShutFoldersSection shut={shut} recheck={recheck} />
      {findings.map((finding) => (
        <List.Section
          key={finding.list}
          title={finding.list}
          subtitle={`${finding.count} ${finding.count === 1 ? "item" : "items"} · ${size(finding.bytes)}${finding.partial ? " so far" : ""}${finding.count > finding.examples.length ? ` · ${finding.examples.length} shown` : ""}`}
        >
          {finding.examples.map((file) => (
            <FileItem
              key={`${finding.list}-${file.path}`}
              file={file}
              extraActions={<BrelloActions openTitle="Review in Brello" onReload={revalidate} />}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
