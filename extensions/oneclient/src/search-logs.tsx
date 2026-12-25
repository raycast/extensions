import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { join } from "node:path";
import { useState } from "react";
import { CopyLogActions } from "./copy";
import { InstanceFilter } from "./instance-filter";
import { getInstances, keywords } from "./instances";
import { LiveLog } from "./live-log";
import { getLogs, Log } from "./logs";
import { OneClientError } from "./oneclient";

async function getData() {
  const instances = await getInstances();
  return { instances, logs: await getLogs(instances) };
}

function kindOf({ name }: Log) {
  if (name === "latest.log") return "Latest Logs";
  return name.startsWith("crash-") ? "Crash Reports" : "Older Logs";
}

export function Logs({ instance }: { instance?: string }) {
  const { data, error, isLoading, revalidate } = usePromise(getData, [], { onError: () => {} });
  const [chosen, setChosen] = useState(instance ?? "all");
  const shown = data?.logs.filter((l) => chosen === "all" || l.instances.some((i) => i.folder_name === chosen));
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      filtering
      searchBarPlaceholder="Search logs and crash reports"
      searchBarAccessory={data && <InstanceFilter instances={data.instances} start={instance} onChange={setChosen} />}
    >
      {error ? (
        <OneClientError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.Document} title="No Logs" actions={<ActionPanel>{refresh}</ActionPanel>} />
      )}
      {["Latest Logs", "Crash Reports", "Older Logs"].map((section) => (
        <List.Section key={section} title={section}>
          {shown
            ?.filter((log) => kindOf(log) === section)
            .map(({ path, name, instances, modified }) => {
              const names = instances.map((i) => i.name).join(", ");
              const latest = name === "latest.log";
              return (
                <List.Item
                  key={path}
                  icon={section === "Crash Reports" ? Icon.Bug : Icon.Document}
                  title={latest ? names : name}
                  subtitle={latest ? undefined : names}
                  keywords={instances.flatMap(keywords)}
                  accessories={[{ date: modified, tooltip: modified.toLocaleString() }]}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title={latest ? "Live Log" : "View End of Log"}
                        icon={Icon.Terminal}
                        target={<LiveLog title={names} path={path} />}
                      />
                      <Action.Open title="Open Log" icon={Icon.Document} target={path} />
                      <Action.Open title="Open Logs Folder" icon={Icon.Folder} target={join(path, "..")} />
                      <CopyLogActions name={latest ? names : name.replace(/\..*$/, "")} path={path} />
                      <Action.CopyToClipboard title="Copy Log Path" content={path} />
                      {refresh}
                    </ActionPanel>
                  }
                />
              );
            })}
        </List.Section>
      ))}
    </List>
  );
}

export default function SearchLogs() {
  return <Logs />;
}
