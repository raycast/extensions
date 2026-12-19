import {
  Action,
  ActionPanel,
  Color,
  confirmAlert,
  Icon,
  LaunchProps,
  List,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { useMemo } from "react";
import { health, providerRows, quotaLabel, threadRows } from "./model";
import {
  deviceIcon,
  machineIcon,
  metrics,
  providerIcon,
  quotas,
  quotaText,
  ThreadAction,
  workingSpinner,
} from "./presentation";
import { useHiddenMachines } from "./hidden-machines";
import { pair, useActivity } from "./use-activity";

async function connect(id: string, name: string, reload: () => void) {
  if (
    !(await confirmAlert({
      title: "Connect to " + name + "?",
      message:
        "Use the full-access T3 link to pair Raycast. This uses local access management for 45 seconds. The saved connection is read-only.",
      primaryAction: { title: "Connect" },
    }))
  )
    return;
  const toast = await showToast({ style: Toast.Style.Animated, title: "Connecting to " + name });
  try {
    await pair(id);
    toast.style = Toast.Style.Success;
    toast.title = "Connected to " + name;
    reload();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Connection failed";
    toast.message = error instanceof Error ? error.message : "Check T3 Code.";
  }
}

function Windows({ id }: { id: string }) {
  const { machines, loading, error } = useActivity("providers");
  const provider = useMemo(() => providerRows(machines).find((p) => p.id === id), [machines, id]);
  return (
    <List
      navigationTitle={provider?.name ?? "Usage Limits"}
      isLoading={loading}
      searchBarPlaceholder="Filter usage limits"
    >
      <List.EmptyView title={error ?? provider?.hint ?? "No usage reported"} />
      <List.Section title={provider?.name} subtitle={provider?.machine}>
        {provider?.windows.map((w, i) => (
          <List.Item
            key={i}
            icon={Icon.Gauge}
            title={quotaLabel(w)}
            accessories={[
              ...(w.resetsAt ? [{ text: "Resets " + new Date(w.resetsAt).toLocaleString() }] : []),
              { tag: quotaText(w, " left") },
            ]}
          />
        ))}
      </List.Section>
    </List>
  );
}

export default function Overview({ launchContext }: LaunchProps<{ launchContext: { id?: string } }>) {
  const { machines, loading, error, reload } = useActivity("overview");
  const threads = useMemo(() => threadRows(machines), [machines]);
  const providers = useMemo(() => providerRows(machines), [machines]);
  const environmentsHidden = useHiddenMachines("environments");
  const threadsHidden = useHiddenMachines("threads");
  const hideAction = (list: "environments" | "threads", id: string, name: string) => {
    const { hidden, toggle } = list === "environments" ? environmentsHidden : threadsHidden;
    const isHidden = !!hidden?.has(id);
    const widget = list === "environments" ? "Environments" : "Thread Updates";
    const what = list === "environments" ? "" : "Threads ";
    return (
      <Action
        key={list}
        title={(isHidden ? "Show " : "Hide ") + what + "in " + widget}
        icon={isHidden ? Icon.Eye : Icon.EyeDisabled}
        shortcut={{ modifiers: ["cmd", "shift"], key: list === "environments" ? "h" : "t" }}
        onAction={async () => {
          const nowHidden = await toggle(id);
          await showToast({
            style: Toast.Style.Success,
            title: (nowHidden ? "Hidden " : "Showing ") + (list === "environments" ? name : name + "'s threads"),
            message: (nowHidden ? "Removed from the " : "Back in the ") + widget + " widget",
          });
        }}
      />
    );
  };
  const refresh = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={reload} shortcut={Keyboard.Shortcut.Common.Refresh} />
  );
  return (
    <List
      isLoading={loading}
      selectedItemId={launchContext?.id}
      searchBarPlaceholder="Filter threads, providers, and environments"
    >
      <List.EmptyView title={error ?? "No activity"} />
      <List.Section title={threads[0]?.input ? "Needs Input" : "Working"}>
        {threads.map((t) => (
          <List.Item
            key={t.id}
            id={t.id}
            title={t.name}
            subtitle={t.machine}
            icon={t.device ? deviceIcon(t.device) : undefined}
            accessories={[
              { tag: { value: t.input ?? "Working", color: t.input ? Color.Orange : Color.Blue } },
              { date: new Date(t.time) },
            ]}
            actions={
              <ActionPanel>
                <ThreadAction url={t.url} />
                {refresh}
                {hideAction("threads", t.machineId, t.machine)}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Provider Usage" subtitle="Quota left">
        {providers.map((p) => (
          <List.Item
            key={p.id}
            id={p.id}
            title={p.name}
            subtitle={p.machine}
            icon={providerIcon(p.driver)}
            accessories={quotas(p.windows, p.hint, p.active ? workingSpinner : undefined)}
            actions={
              <ActionPanel>
                <Action.Push title="Show All Limits" icon={Icon.Gauge} target={<Windows id={p.id} />} />
                {refresh}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Environments" subtitle="CPU · Memory · Running threads">
        {machines.map((m) => {
          const needsPair = !m.local && !m.connected;
          const hiddenIn = [
            environmentsHidden.hidden?.has(m.id) && "Environments",
            threadsHidden.hidden?.has(m.id) && "Thread Updates",
          ].filter(Boolean);
          return (
            <List.Item
              key={m.id}
              id={m.id}
              title={m.name}
              icon={machineIcon(m)}
              subtitle={
                (m.local && error ? error : health(m).status + (needsPair ? " · Link for metrics" : "")) +
                (hiddenIn.length ? " · Hidden in " + hiddenIn.join(" and ") : "")
              }
              accessories={metrics(m)}
              actions={
                <ActionPanel>
                  {needsPair && (
                    <Action
                      title="Connect Environment"
                      icon={Icon.Link}
                      onAction={() => connect(m.id, m.name, reload)}
                    />
                  )}
                  {refresh}
                  {hideAction("environments", m.id, m.name)}
                  {hideAction("threads", m.id, m.name)}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
