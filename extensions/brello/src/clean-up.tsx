import { Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { BrelloActions } from "./components/BrelloActions";
import { FileItem } from "./components/FileItem";
import { ProblemView } from "./components/ProblemView";
import { helper, size } from "./lib/brello";
import { problemOf, readers } from "./lib/helper";

export default function CleanUp() {
  const { data, error, isLoading, revalidate } = useCachedPromise(() => readers.cleanUp(helper()), [], {
    keepPreviousData: true,
  });

  if (error && !data) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;

  const findings = data ?? [];
  const total = findings.reduce((sum, finding) => sum + finding.bytes, 0);

  return (
    <List
      isLoading={isLoading}
      navigationTitle={findings.length > 0 ? `${size(total)} Could Be Freed` : "Space to Free"}
      searchBarPlaceholder="Filter what Clean up found"
    >
      {!isLoading && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="Nothing to Free"
          description="Brello's Clean up found no large files, forgotten downloads, old screenshots, old installers, big old videos or unused apps."
        />
      )}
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
