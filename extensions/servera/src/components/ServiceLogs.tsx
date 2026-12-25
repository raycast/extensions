import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { base, listLogs } from "../lib/api";
import { dashboardUrl, type ServiceRow } from "../lib/model";
import { EmptyView, ReloadAction, showError } from "../lib/ui";

const levelColor: Record<string, Color> = { error: Color.Red, warn: Color.Orange, debug: Color.SecondaryText };

/** The lines a service wrote. They may hold anything, so they are never put into Raycast's cache. */
export function ServiceLogs({ service }: { service: ServiceRow }) {
  const [search, setSearch] = useState("");
  const [since, setSince] = useState("1h");
  const [detail, setDetail] = useState(false);
  const abortable = useRef<AbortController>(null);
  const { data, error, isLoading, revalidate } = usePromise(
    async (search: string, since: string) => listLogs(service, { search, since }, abortable.current?.signal),
    [search, since],
    { abortable, onError: (error) => void showError("Cannot read the logs", error) },
  );
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={detail && !!data?.length}
      filtering={false}
      throttle
      onSearchTextChange={setSearch}
      navigationTitle={`${service.name} · ${service.environmentName}`}
      searchBarPlaceholder="Search, or @level:error"
      searchBarAccessory={
        <List.Dropdown tooltip="How far back" value={since} onChange={setSince}>
          <List.Dropdown.Item title="Last 15 Minutes" value="15m" />
          <List.Dropdown.Item title="Last Hour" value="1h" />
          <List.Dropdown.Item title="Last 24 Hours" value="24h" />
        </List.Dropdown>
      }
    >
      {data?.map((line) => (
        <List.Item
          key={line.id}
          id={String(line.id)}
          icon={{ source: Icon.Dot, tintColor: levelColor[line.level] ?? Color.Blue }}
          title={line.message}
          accessories={detail ? undefined : [{ text: new Date(line.ts).toLocaleTimeString() }]}
          detail={<List.Item.Detail markdown={codeBlock(line.message)} metadata={<Facts line={line} />} />}
          actions={
            <ActionPanel>
              <Action
                title={detail ? "Hide Whole Line" : "Show Whole Line"}
                icon={Icon.AppWindowSidebarRight}
                onAction={() => setDetail(!detail)}
              />
              <Action.CopyToClipboard title="Copy Line" icon={Icon.Clipboard} content={line.message} />
              <Action.CopyToClipboard
                title="Copy All Lines"
                icon={Icon.Clipboard}
                content={[...data]
                  .reverse()
                  .map((l) => `${l.ts} ${l.message}`)
                  .join("\n")}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action.OpenInBrowser
                title="Open in Servera"
                icon={Icon.Globe}
                url={dashboardUrl(base(), { ...service, serviceId: service.id, tab: "logs" })}
              />
              <ReloadAction reload={revalidate} />
            </ActionPanel>
          }
        />
      ))}
      {!isLoading && (
        <EmptyView error={error} title="No Lines" description="Nothing in this time." reload={revalidate} />
      )}
    </List>
  );
}

function Facts({ line }: { line: { ts: string; level: string; replica: string } }) {
  return (
    <List.Item.Detail.Metadata>
      <List.Item.Detail.Metadata.Label title="Time" text={new Date(line.ts).toLocaleString()} />
      <List.Item.Detail.Metadata.Label title="Level" text={line.level} />
      {line.replica && <List.Item.Detail.Metadata.Label title="Replica" text={line.replica} />}
    </List.Item.Detail.Metadata>
  );
}

/** Indented, so that nothing in the line, not even a fence, is read as Markdown. */
const codeBlock = (text: string) =>
  text
    .split("\n")
    .map((l) => `    ${l}`)
    .join("\n");
