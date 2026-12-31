import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { byGameDir, getInstances } from "./instances";
import { LiveLog } from "./live-log";
import { OneClientError } from "./oneclient";

async function getLogs() {
  const logs = await Promise.all(
    byGameDir(await getInstances()).map(async ([folder, sharing]) => {
      const path = join(folder, "logs", "latest.log");
      const file = await stat(path).catch(() => undefined);
      return file && { path, sharing, modified: file.mtime };
    }),
  );
  return logs.filter((log) => !!log).sort((a, b) => b.modified.getTime() - a.modified.getTime());
}

export default function SearchLogs() {
  const { data, error, isLoading, revalidate } = usePromise(getLogs, [], { onError: () => {} });
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search by instance or version">
      {error ? (
        <OneClientError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Document} title="No Logs" actions={<ActionPanel>{refresh}</ActionPanel>} />
      )}
      {data?.map(({ path, sharing, modified }) => (
        <List.Item
          key={path}
          icon={Icon.Document}
          title={sharing.map((i) => i.name).join(", ")}
          keywords={sharing.flatMap((i) => [i.name, i.mc_version])}
          accessories={[{ date: modified, tooltip: modified.toLocaleString() }]}
          actions={
            <ActionPanel>
              <Action.Push
                title="View Live Log"
                icon={Icon.Terminal}
                target={<LiveLog title={sharing.map((i) => i.name).join(", ")} path={path} />}
              />
              <Action.Open title="Open Latest Log" icon={Icon.Document} target={path} />
              <Action.Open title="Open Logs Folder" icon={Icon.Folder} target={join(path, "..")} />
              <Action.CopyToClipboard title="Copy Log File" content={{ file: path }} />
              <Action.CopyToClipboard title="Copy Log Path" content={path} />
              {refresh}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
