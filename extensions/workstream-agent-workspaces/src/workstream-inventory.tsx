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

export default function WorkstreamInventory() {
  const settings = getPreferenceValues<Preferences>();
  const {
    data: streamsData,
    error: streamsError,
    isLoading: streamsLoading,
    revalidate: reloadStreams,
  } = usePromise(listStreams, [settings], { onError: () => {} });
  const {
    data: basesData,
    error: basesError,
    isLoading: basesLoading,
    revalidate: reloadBases,
  } = usePromise(listBases, [settings], { onError: () => {} });
  const {
    data: templatesData,
    error: templatesError,
    isLoading: templatesLoading,
    revalidate: reloadTemplates,
  } = usePromise(listTemplates, [settings], { onError: () => {} });

  const streams = streamsData ?? [];
  const bases = basesData ?? [];
  const templates = templatesData ?? [];
  const isLoading = streamsLoading || basesLoading || templatesLoading;
  const errors = [
    { title: "Could Not Read Workstreams", error: streamsError },
    { title: "Could Not Read Base Repositories", error: basesError },
    { title: "Could Not Read Templates", error: templatesError },
  ].filter(({ error }) => error !== undefined);
  const hasItems = streams.length + bases.length + templates.length > 0;
  const hasData =
    streamsData !== undefined ||
    basesData !== undefined ||
    templatesData !== undefined;
  const error = errors[0]?.error;
  const missingCli = errors.some(
    ({ error }) => error instanceof MissingCliError,
  );

  const leasedCount = streams.filter((s) => s.owner !== "idle").length;
  const agentCount = streams.filter((s) => s.owner.startsWith("agent:")).length;
  const dirtyCount = streams.filter((s) => !s.clean).length;
  const missingBases = bases.filter((b) => !b.exists).length;

  const refresh = () => {
    void reloadStreams();
    void reloadBases();
    void reloadTemplates();
  };
  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search repositories and templates…"
    >
      {!hasData && missingCli ? (
        <MissingCliEmptyView onRefresh={refresh} />
      ) : (
        !isLoading && (
          <List.EmptyView
            title={error ? "Could Not Read Inventory" : "Nothing Registered"}
            description={
              error?.message ??
              "Run `workstream base add` or save a template to populate inventory."
            }
            actions={<ActionPanel>{refreshAction}</ActionPanel>}
          />
        )
      )}

      {hasData && errors.length > 0 && (
        <List.Section title="Inventory Errors">
          {errors.map(({ title, error }) => (
            <List.Item
              key={title}
              icon={Icon.ExclamationMark}
              title={title}
              subtitle={error?.message}
              actions={<ActionPanel>{refreshAction}</ActionPanel>}
            />
          ))}
        </List.Section>
      )}

      {hasItems && streamsData !== undefined && (
        <List.Section title="Local Overview">
          <List.Item
            icon={Icon.BarChart}
            title="Workstreams Summary"
            subtitle={`${streams.length} total${settings.showOwners ? ` · ${leasedCount} leased (${agentCount} agent)` : ""} · ${dirtyCount} dirty`}
            accessories={[
              ...(basesData ? [{ text: `${bases.length} bases` }] : []),
              ...(templatesData
                ? [{ text: `${templates.length} templates` }]
                : []),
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
            actions={<ActionPanel>{refreshAction}</ActionPanel>}
          />
        </List.Section>
      )}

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
