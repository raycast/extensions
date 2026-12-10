import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  Widget,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRankedStreams } from "../launch.ts";
import { readWidgetStreams } from "../widget-streams.ts";
import { MissingCliError } from "../workstream.ts";
import type { Settings } from "../workstream.ts";
import { openWidgetCommand } from "./shared.ts";

const maxItems = 12;

export default function WorkstreamListCard() {
  const settings = getPreferenceValues<Settings>();
  const { data, error, isLoading, revalidate } = usePromise(
    readWidgetStreams,
    [settings],
    { onError: () => {} },
  );
  const streams = useRankedStreams(settings, !error && data ? data : []);

  let empty = { title: "No workstreams", subtitle: "Open List Workstreams" };
  if (isLoading) {
    empty = { title: "Workstream List", subtitle: "Checking workstreams" };
  } else if (error instanceof MissingCliError) {
    empty = {
      title: "Install the Workstream CLI",
      subtitle: "Open List Workstreams",
    };
  } else if (error) {
    empty = {
      title: "Couldn’t read workstreams",
      subtitle: "Check the CLI and configuration",
    };
  } else if (data === undefined) {
    empty = {
      title: "Workstream CLI update required",
      subtitle: "Open List Workstreams",
    };
  }

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="List Workstreams"
            icon={Icon.List}
            onAction={() => openWidgetCommand("list-workstreams")}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState {...empty} />
      {streams.slice(0, maxItems).map((stream) => (
        <Widget.List.Item
          key={stream.name}
          id={stream.name}
          title={stream.name}
          subtitle={`${stream.repo_count} ${stream.repo_count === 1 ? "repo" : "repos"}`}
          actions={
            <ActionPanel>
              <Action
                title="Open Workstream"
                icon={Icon.Folder}
                onAction={() =>
                  openWidgetCommand("resume-workstream", {
                    stream: stream.name,
                  })
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
