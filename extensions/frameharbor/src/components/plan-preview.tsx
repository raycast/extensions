import { Action, ActionPanel, Color, Icon, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { IngestOptions } from "../cli/arguments";
import type { Cli } from "../cli/client";
import type { Plan, Source } from "../cli/documents";
import { formatBytes, formatCount, formatFiles, oneLine, placeName, shortPath } from "../lib/format";
import { planToIngestOptions } from "../lib/plan";
import type { TrackedJob } from "../lib/rows";
import { ErrorView } from "./error-view";
import { IngestForm } from "./ingest-form";

interface Props {
  cli: Cli;
  source: Source;
  onIngest: (options: IngestOptions) => void;
  onStarted: (job: TrackedJob) => void;
}

export function PlanPreview({ cli, source, onIngest, onStarted }: Props) {
  const { pop } = useNavigation();
  const { data, error, isLoading, revalidate } = usePromise(
    async (path: string) => {
      const config = await cli.config();
      const plan = await cli.plan(path, {
        destinations: config.destinations,
        layout: config.layout,
      });
      return { plan, eject: config.eject };
    },
    [source.path],
    { onError: () => undefined },
  );
  if (error) return <ErrorView error={error} onRetry={revalidate} />;

  const plan = data?.plan;

  function ingest() {
    if (!data) return;
    const options = planToIngestOptions(data.plan, data.eject);
    pop();
    onIngest(options);
  }

  // The form closes itself, which would leave this plan on top of the list that shows the progress.
  function followFromList(job: TrackedJob) {
    pop();
    onStarted(job);
  }

  const actions = (folder?: string) => (
    <ActionPanel>
      {plan?.ready && <Action title="Ingest" icon={Icon.Download} onAction={ingest} />}
      <Action.Push
        title="Ingest with Options…"
        icon={Icon.Cog}
        target={<IngestForm cli={cli} source={source} onStarted={followFromList} />}
      />
      {folder && <Action.CopyToClipboard title="Copy Folder Path" content={folder} />}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Plan for ${oneLine(source.name)}`}
      searchBarPlaceholder="Search folders"
    >
      <List.EmptyView icon={Icon.Folder} title={isLoading ? "Planning…" : "Nothing to copy"} actions={actions()} />
      {plan && (
        <>
          <List.Section title="Problems">
            {plan.problems.map((problem) => (
              <List.Item
                key={`${problem.code} ${problem.destination}`}
                icon={{ source: Icon.Warning, tintColor: Color.Orange }}
                title={oneLine(problem.message)}
                actions={actions()}
              />
            ))}
          </List.Section>
          <List.Section title="Destinations">
            {plan.destinations.map((destination) => (
              <List.Item
                key={destination.path}
                icon={Icon.HardDrive}
                title={placeName(destination.path)}
                subtitle={shortPath(destination.path)}
                accessories={destinationAccessories(destination)}
                actions={actions(destination.path)}
              />
            ))}
          </List.Section>
          <List.Section title="Folders" subtitle={formatFiles(plan)}>
            {plan.folders.map((folder) => (
              <List.Item
                key={folder.path}
                icon={Icon.Folder}
                title={oneLine(folder.path) || "Top level of the destination"}
                accessories={[{ text: formatCount(folder.files, "file") }, { text: formatBytes(folder.bytes) }]}
                actions={actions(folder.path)}
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function destinationAccessories({ copy, existing }: Plan["destinations"][number]): List.Item.Accessory[] {
  return [
    ...(existing.files > 0 ? [{ text: `${existing.files.toLocaleString("en-US")} already there` }] : []),
    { text: `${copy.files.toLocaleString("en-US")} new, ${formatBytes(copy.bytes)}` },
  ];
}
