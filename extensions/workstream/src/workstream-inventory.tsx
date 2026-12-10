import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  List,
  open,
  popToRoot,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { NewStreamForm } from "./forms.tsx";
import { MissingCliEmptyView } from "./missing-cli.tsx";
import {
  listBases,
  listStreams,
  listTemplates,
  MissingCliError,
} from "./workstream.ts";
import type { Settings } from "./workstream.ts";

export default function WorkstreamInventory() {
  const settings = getPreferenceValues<Settings>();
  const {
    data: streamsData,
    isLoading: streamsLoading,
    revalidate: reloadStreams,
  } = usePromise(listStreams, [settings]);
  const {
    data: basesData,
    error: basesError,
    isLoading: basesLoading,
    revalidate: reloadBases,
  } = usePromise(listBases, [settings]);
  const {
    data: templatesData,
    isLoading: templatesLoading,
    revalidate: reloadTemplates,
  } = usePromise(listTemplates, [settings]);

  const streams = streamsData ?? [];
  const bases = basesData ?? [];
  const templates = templatesData ?? [];

  const leasedCount = streams.filter((s) => s.owner !== "idle").length;
  const agentCount = streams.filter((s) => s.owner.startsWith("agent:")).length;
  const dirtyCount = streams.filter((s) => !s.clean).length;
  const missingBases = bases.filter((b) => !b.exists).length;

  const refresh = () => {
    void reloadStreams();
    void reloadBases();
    void reloadTemplates();
  };

  return (
    <List
      isLoading={streamsLoading || basesLoading || templatesLoading}
      searchBarPlaceholder="Search repositories and templates…"
    >
      {basesError instanceof MissingCliError ? (
        <MissingCliEmptyView onRefresh={refresh} />
      ) : (
        <List.EmptyView
          title={basesError ? "Could Not Read Inventory" : "Nothing Registered"}
          description={
            basesError?.message ??
            "Run `workstream base add` or save a template to populate inventory."
          }
        />
      )}

      <List.Section title="Local Overview">
        <List.Item
          icon={Icon.BarChart}
          title="Workstreams Summary"
          subtitle={`${streams.length} total${settings.showOwners ? ` · ${leasedCount} leased (${agentCount} agent)` : ""} · ${dirtyCount} dirty`}
          accessories={[
            { text: `${bases.length} bases` },
            { text: `${templates.length} templates` },
            ...(missingBases > 0
              ? [
                  {
                    tag: {
                      value: `${missingBases} missing base`,
                      color: Color.Red,
                    },
                  },
                ]
              : []),
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section title={`Base Repositories (${bases.length})`}>
        {bases.map((base) => (
          <List.Item
            key={base.alias}
            icon={base.exists ? Icon.HardDrive : Icon.Warning}
            title={base.alias}
            subtitle={base.path}
            keywords={[base.path, base.default_branch]}
            accessories={[
              { text: base.default_branch, icon: Icon.ArrowRight },
              ...(base.submodules ? [{ text: "submodules" }] : []),
              {
                tag: {
                  value: base.exists ? "OK" : "Missing",
                  color: base.exists ? Color.Green : Color.Red,
                },
              },
            ]}
            actions={
              <ActionPanel>
                {base.exists && (
                  <Action
                    title="Open in Finder"
                    icon={Icon.Finder}
                    onAction={() => void open(base.path, "com.apple.finder")}
                  />
                )}
                <Action.CopyToClipboard title="Copy Path" content={base.path} />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      <List.Section title={`Templates (${templates.length})`}>
        {templates.map((tpl) => (
          <List.Item
            key={tpl.name}
            icon={Icon.Document}
            title={tpl.name}
            subtitle={tpl.description || "No description"}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Create Workstream from Template"
                  icon={Icon.Plus}
                  target={
                    <NewStreamForm
                      settings={settings}
                      initialTemplate={tpl.name}
                      onDone={() => {
                        refresh();
                        void popToRoot();
                      }}
                    />
                  }
                />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  onAction={refresh}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
