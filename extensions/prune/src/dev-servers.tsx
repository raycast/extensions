import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { OpenPruneScreen, usePruneAppAvailable } from "./app-link";
import { ReportList, formatBytes, useReport } from "./report";

type Server = { pid: number; name: string; kind: string; ports: number[]; memoryBytes: number; folder?: string };

export default function Command() {
  const appAvailable = usePruneAppAvailable();
  const { data, ...state } = useReport<Server[]>(["servers", "--json"]);
  return (
    <ReportList title="Dev Servers" {...state} empty="No Dev Servers Listening">
      {data?.map((server) => (
        <List.Item
          key={server.pid}
          title={server.name}
          subtitle={server.ports.map((port) => ":" + port).join(", ")}
          icon={Icon.Network}
          accessories={[{ text: server.kind }, { text: formatBytes(server.memoryBytes) }]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Ports" content={server.ports.join(", ")} />
              {server.folder && <Action.ShowInFinder path={server.folder} />}
              <Action.CopyToClipboard title="Copy Process Number" content={String(server.pid)} />
              {appAvailable && <OpenPruneScreen route="dev-servers" title="Manage Processes in Prune" />}
            </ActionPanel>
          }
        />
      ))}
    </ReportList>
  );
}
