import { Action, ActionPanel, Color, Icon, LaunchProps, List, showToast, Toast, Keyboard } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { VitalsError, measuredText } from "./lib/components";
import { appIcon, glyph, ring, tint, Reading } from "./lib/look";
import { AppSummary, Metric, TopApps } from "./lib/types";
import {
  folderName,
  formatMemory,
  formatPercent,
  formatRate,
  formatWatts,
  quitThroughVitals,
  runVitals,
  showInVitals,
  vitals,
} from "./lib/vitals";

const METRICS: { value: Metric; title: string; icon: Icon }[] = [
  { value: "cpu", title: "CPU", icon: Icon.ComputerChip },
  { value: "memory", title: "Memory", icon: Icon.MemoryStick },
  { value: "power", title: "Energy", icon: Icon.Bolt },
  { value: "disk", title: "Disk", icon: Icon.HardDrive },
  { value: "network", title: "Network", icon: Icon.Network },
];

/** The figure an app is ranked by, as Vitals writes it. */
function figure(app: AppSummary, by: Metric): string {
  switch (by) {
    case "cpu":
      return formatPercent(app.cpu_percent);
    case "memory":
      return formatMemory(app.memory_mb);
    case "power":
      return formatWatts(app.power_watts);
    case "disk":
      return formatRate(app.disk_mb_per_s);
    case "network":
      return formatRate(app.network_mb_per_s);
  }
}

/** The number an app is ranked by, for its ring. */
function amount(app: AppSummary, by: Metric): number {
  switch (by) {
    case "cpu":
      return app.cpu_percent ?? 0;
    case "memory":
      return app.memory_mb ?? 0;
    case "power":
      return app.power_watts ?? 0;
    case "disk":
      return app.disk_mb_per_s ?? 0;
    case "network":
      return app.network_mb_per_s ?? 0;
  }
}

const READING: Record<Metric, Reading> = {
  cpu: "cpu",
  memory: "memory",
  power: "power",
  disk: "disk",
  network: "network",
};

const keyOf = (app: AppSummary) => app.path ?? app.name;

/** How long the list must be left alone before it re-ranks under the cursor. */
const SETTLED_MS = 8000;

/** A deeplink or quicklink may name the ranking: `launchContext={"by":"memory"}`. */
export default function TopAppsCommand(props: LaunchProps<{ launchContext?: { by?: Metric } }>) {
  const [by, setBy] = useCachedState<Metric>("top-apps-by", "cpu");
  useEffect(() => {
    const asked = props.launchContext?.by;
    if (asked && METRICS.some((metric) => metric.value === asked)) setBy(asked);
  }, []);
  const [showsDetail, setShowsDetail] = useCachedState("top-apps-detail", false);
  const { data, isLoading, error, revalidate } = usePromise(
    (metric: Metric) => vitals<TopApps>(["top", metric, "20"]),
    [by],
  );
  // Live, as the dropdown is: every three seconds while the list is open.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 3000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (tick > 0) revalidate();
  }, [tick]);

  // The figures change every three seconds; the order doesn't while someone is moving through the
  // list, so the row under the cursor stays the one they chose. It re-ranks while nobody has moved,
  // once they have left it alone for a few seconds, when they change the ranking, or with ⌘R.
  const order = useRef<{ by: Metric; keys: string[] }>({ by, keys: [] });
  const lastMove = useRef(0);
  const selected = useRef<string | null | undefined>(undefined);
  const shown = useRef(new Map<string, AppSummary>());
  const [rerankAsked, setRerankAsked] = useState(0);
  const apps = useMemo(() => {
    const fresh = data?.apps ?? [];
    const held = order.current;
    const settled = Date.now() - lastMove.current > SETTLED_MS;
    if (held.by !== by || !held.keys.length || settled) {
      order.current = { by, keys: fresh.map(keyOf) };
      return fresh;
    }
    // An app that falls out of the top 20 keeps its row, with its last figures, until the list
    // re-ranks: a row never vanishes from under the cursor.
    const byKey = new Map(held.keys.map((key) => [key, shown.current.get(key)]));
    for (const app of fresh) byKey.set(keyOf(app), app);
    const kept = held.keys.filter((key) => byKey.get(key));
    const arrived = fresh.map(keyOf).filter((key) => !kept.includes(key));
    order.current = { by, keys: [...kept, ...arrived] };
    return order.current.keys.map((key) => byKey.get(key)!);
  }, [data, by, rerankAsked]);
  shown.current = new Map(apps.map((app) => [keyOf(app), app]));
  const leader = Math.max(...(data?.apps ?? []).map((app) => amount(app, by)), 0);
  const rerank = () => {
    lastMove.current = 0;
    setRerankAsked((n) => n + 1);
    revalidate();
  };

  const dropdown = (
    <List.Dropdown tooltip="Rank by" value={by} onChange={(value) => setBy(value as Metric)}>
      {METRICS.map((metric) => (
        <List.Dropdown.Item key={metric.value} value={metric.value} title={metric.title} icon={metric.icon} />
      ))}
    </List.Dropdown>
  );

  if (error && !data) {
    return (
      <List searchBarAccessory={dropdown}>
        <VitalsError error={error} onRetry={revalidate} />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading && !data}
      isShowingDetail={showsDetail}
      searchBarPlaceholder="Filter apps"
      searchBarAccessory={dropdown}
      onSelectionChange={(id) => {
        // Raycast selects the first row on its own when the list opens: only a move after that counts.
        if (selected.current !== undefined && id !== selected.current) lastMove.current = Date.now();
        selected.current = id ?? null;
      }}
    >
      <List.Section
        title={`By ${METRICS.find((m) => m.value === by)?.title}`}
        subtitle={
          data
            ? `${data.apps_running ?? data.apps.length} apps · ${measuredText(data.measured_seconds_ago)}`
            : undefined
        }
      >
        {apps.map((app) => (
          <List.Item
            key={keyOf(app)}
            id={keyOf(app)}
            title={app.name}
            icon={appIcon(app.name, app.path, app.is_macos ? Icon.Desktop : Icon.AppWindow)}
            subtitle={showsDetail ? undefined : app.projects?.length ? folderName(app.projects[0]) : undefined}
            keywords={app.projects?.map(folderName)}
            accessories={[
              ...(!showsDetail && app.ports?.length
                ? [{ text: `:${app.ports[0]}`, tooltip: `Listening on ${app.ports.join(", ")}` }]
                : []),
              {
                icon: amount(app, by) > 0 && leader > 0 ? ring(amount(app, by) / leader, tint(READING[by])) : undefined,
                text: { value: figure(app, by), color: Color.PrimaryText },
                tooltip: `${app.processes_count ?? 1} process${app.processes_count === 1 ? "" : "es"}`,
              },
            ]}
            detail={<AppDetail app={app} />}
            actions={
              <AppActions
                app={app}
                showsDetail={showsDetail}
                toggleDetail={() => setShowsDetail(!showsDetail)}
                onChange={rerank}
              />
            }
          />
        ))}
      </List.Section>
    </List>
  );
}

function AppDetail({ app }: { app: AppSummary }) {
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="CPU" text={formatPercent(app.cpu_percent)} icon={glyph("cpu")} />
          <List.Item.Detail.Metadata.Label title="Memory" text={formatMemory(app.memory_mb)} icon={glyph("memory")} />
          <List.Item.Detail.Metadata.Label title="Energy" text={formatWatts(app.power_watts)} icon={glyph("power")} />
          <List.Item.Detail.Metadata.Label title="Disk" text={formatRate(app.disk_mb_per_s)} icon={glyph("disk")} />
          <List.Item.Detail.Metadata.Label
            title="Network"
            text={formatRate(app.network_mb_per_s)}
            icon={glyph("network")}
          />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Processes" text={`${app.processes_count ?? 1}`} />
          {app.ports?.length ? <List.Item.Detail.Metadata.Label title="Ports" text={app.ports.join(", ")} /> : null}
          {app.projects?.length ? (
            <List.Item.Detail.Metadata.TagList title="Projects">
              {app.projects.map((project) => (
                <List.Item.Detail.Metadata.TagList.Item key={project} text={folderName(project)} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          ) : null}
          {app.is_macos ? <List.Item.Detail.Metadata.Label title="Part of" text="macOS" icon={Icon.Desktop} /> : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function AppActions({
  app,
  showsDetail,
  toggleDetail,
  onChange,
}: {
  app: AppSummary;
  showsDetail: boolean;
  toggleDetail: () => void;
  onChange: () => void;
}) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action title="Show in Vitals" icon={Icon.AppWindowSidebarLeft} onAction={() => showInVitals(app.name)} />
        <Action
          title={showsDetail ? "Hide Details" : "Show Details"}
          icon={Icon.Sidebar}
          shortcut={{ modifiers: ["cmd"], key: "d" }}
          onAction={toggleDetail}
        />
        <Action
          title="Rank Again Now"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onChange}
        />
      </ActionPanel.Section>
      {!app.is_macos && (
        <ActionPanel.Section>
          <Action
            title="Quit"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["ctrl"], key: "x" }}
            onAction={async () => {
              if (await quitThroughVitals({ app: app.name }, app.name)) onChange();
            }}
          />
          <Action
            title="Suspend"
            icon={Icon.Pause}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            onAction={() => suspend(app.name, true)}
          />
          <Action
            title="Resume"
            icon={Icon.Play}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            onAction={() => suspend(app.name, false)}
          />
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy Name" content={app.name} />
        {app.path && <Action.ShowInFinder path={app.path} />}
      </ActionPanel.Section>
    </ActionPanel>
  );
}

async function suspend(name: string, suspending: boolean) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `${suspending ? "Suspending" : "Resuming"} ${name}…`,
  });
  try {
    await runVitals([suspending ? "suspend" : "resume", name, ...(suspending ? ["--yes"] : [])]);
    toast.style = Toast.Style.Success;
    toast.title = suspending ? `Suspended ${name}` : `Resumed ${name}`;
    toast.message = suspending ? "It uses no CPU until you resume it." : undefined;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't ${suspending ? "suspend" : "resume"} ${name}`;
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
