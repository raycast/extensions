import { Action, ActionPanel, Detail, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { api } from "../lib/api";
import { showError } from "../lib/feedback";
import { codeBlock, taskIcon } from "../lib/format";
import { usePagedList } from "../lib/hooks";
import type { Site } from "../lib/types";
import { ListEmpty } from "./list-empty";

export function EventOutput({ siteUuid, taskUuid }: { siteUuid: string; taskUuid: string }) {
  const { data, isLoading, revalidate } = useCachedPromise(api.event, [siteUuid, taskUuid], {
    onError: (error) => showError("Could not load the output", error),
  });
  const output = data?.output?.trim();
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={data?.name}
      markdown={data ? `# ${data.name}\n\n${output ? codeBlock(output) : "_No output yet._"}` : ""}
      metadata={
        data && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Status" text={data.status} icon={taskIcon(data.status)} />
            {data.exit_code !== null && data.exit_code !== undefined && (
              <Detail.Metadata.Label title="Exit Code" text={String(data.exit_code)} />
            )}
            {data.created_at && (
              <Detail.Metadata.Label title="Started" text={new Date(data.created_at).toLocaleString()} />
            )}
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {output && <Action.CopyToClipboard title="Copy Output" content={output} />}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}

export function SiteEvents({ site }: { site: Site }) {
  const { data, isLoading, error, pagination, revalidate } = usePagedList("events", [site.uuid], (page) =>
    api.events(site.uuid, page),
  );
  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      navigationTitle={`Events: ${site.name}`}
      searchBarPlaceholder="Filter events"
    >
      <ListEmpty error={error} isLoading={isLoading} title="No Recent Events" icon={Icon.Clock} />
      {data?.map((event) => (
        <List.Item
          key={event.uuid}
          icon={taskIcon(event.status)}
          title={event.name}
          accessories={[
            { text: event.status },
            ...(event.created_at ? [{ date: new Date(event.created_at), tooltip: event.created_at }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action.Push
                title="View Output"
                icon={Icon.Terminal}
                target={<EventOutput siteUuid={site.uuid} taskUuid={event.uuid} />}
              />
              <Action.OpenInBrowser title="Open in xCloud" url={site.dashboard_url} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
