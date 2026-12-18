// Dashboard: one row per metric for this Mac or a remote machine, each with a live card.
import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Icon,
  Keyboard,
  type LaunchProps,
  LaunchType,
  List,
  launchCommand,
  openCommandPreferences,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { type ReactNode, useMemo, useState } from "react";
import { accentOf, type Metric } from "./charts/theme";
import {
  LOCAL_PANES,
  PANES,
  PANE_TITLE,
  type Pane,
  type View,
  needsHelper,
  paneCard,
  paneDetails,
  paneValue,
  updatePingScale,
} from "./core/panes";
import type { SortKey } from "./core/process-list";
import { valueOf } from "./core/snapshot";
import { RANGE } from "./charts/history";
import { HistoryActions, HistoryDetail, usePast } from "./ui/history-pane";
import { firstMachine, readPrefs } from "./ui/prefs";
import { PaneDetail } from "./ui/pane-detail";
import { useAppTraffic } from "./ui/use-app-traffic";
import { useBluetooth } from "./ui/use-bluetooth";
import { usePings } from "./ui/use-pings";
import { usePublicIp } from "./ui/use-public-ip";
import { useExtra } from "./ui/use-extra";
import { parseNetworkInfo } from "./parsers/network-info";
import { parsePowerExtras } from "./parsers/power-extras";
import { type Ports, parsePorts, portOwners } from "./parsers/ports";
import { parseServices } from "./parsers/services";
import { parseContainers } from "./parsers/containers";
import { ShowContainersAction } from "./ui/container-actions";
import { trafficOf } from "./store/traffic";
import { useWebsites } from "./ui/use-websites";
import { AddWebsiteAction, ShowWebsitesAction } from "./ui/website-actions";
import { useTailscale, useTailscaleNode } from "./ui/use-tailscale";
import { end } from "./ui/end-process";
import { APPROVAL_ADVICE, BlockedScreen, type Step } from "./ui/blocked";
import { IS_TINYCAST, levelText } from "./ui/launcher";
import { isScrolling, useScrollWatch } from "./ui/scrolling";
import { FixAction, HelperAction, TerminalAction, fixStep } from "./ui/machine-actions";
import { LOCAL, machineChoices } from "./ui/machine-dropdown";
import { MachineForm } from "./ui/machine-form";
import { type Machine, type MachineRef, nameOf, statusText, useMachine } from "./ui/use-machine";
import { useSavedMachines } from "./ui/use-saved-machines";
import { type Pinned, WidgetAction, usePinned } from "./ui/widget-action";

const ICON: Record<Pane, { icon: Icon; metric?: Metric }> = {
  overview: { icon: Icon.Gauge },
  cpu: { icon: Icon.ComputerChip, metric: "cpu" },
  gpu: { icon: Icon.Monitor, metric: "gpu" },
  memory: { icon: Icon.MemoryChip, metric: "memory" },
  disk: { icon: Icon.HardDrive, metric: "disk" },
  network: { icon: Icon.Network, metric: "network" },
  ping: { icon: Icon.Wifi, metric: "network" },
  power: { icon: Icon.Bolt },
  bluetooth: { icon: Icon.Bluetooth },
  sensors: { icon: Icon.Temperature },
  ports: { icon: Icon.Plug, metric: "network" },
  services: { icon: Icon.Gear },
  containers: { icon: Icon.Box, metric: "memory" },
  websites: { icon: Icon.Globe, metric: "network" },
  system: { icon: Icon.Desktop },
};
const SORT: Partial<Record<Pane, SortKey>> = {
  overview: "cpu",
  cpu: "cpu",
  gpu: "gpu",
  memory: "memory",
  disk: "disk",
};
const paneIcon = (pane: Pane) => {
  const { icon, metric } = ICON[pane];
  const tintColor = metric ? { light: accentOf(metric, "light"), dark: accentOf(metric, "dark") } : Color.SecondaryText;
  return { source: icon, tintColor };
};

/** The pane in words, for pasting into a message. */
function paneText(pane: Pane, all: View): string {
  // The public address has its own action, so it never slips into a message.
  const view = { ...all, publicIp: undefined };
  const card = paneCard(pane, view);
  const details = paneDetails(pane, view).map((d) => ("heading" in d ? `\n${d.heading}` : `${d.title}: ${d.text}`));
  return [card.ok ? card.value.alt : PANE_TITLE[pane], ...details].join("\n");
}

/** Written only when asked for: as a ready-made text, every pane's readings would travel with each chart frame. */
async function copyReadings(pane: Pane, view: View) {
  await Clipboard.copy(paneText(pane, view));
  // Tinycast keeps its window open, where a HUD does not show; a toast does.
  if (IS_TINYCAST) await showToast({ style: Toast.Style.Success, title: `Copied ${PANE_TITLE[pane]} readings` });
  else await showHUD(`Copied ${PANE_TITLE[pane]} readings`);
}

const openCommand = (name: string, context?: Record<string, string>) =>
  launchCommand({ name, type: LaunchType.UserInitiated, context });

/**
 * Owners of the ports other machines can reach, the ones worth ending, without the system's own. Three at most, and at the
 * bottom of the menu, because Tinycast shows only its first five rows.
 */
function EndPortOwners({ machine, ports }: { machine: MachineRef; ports: Ports }) {
  const owners = portOwners(ports.list, ["all", "address"]).filter(
    (o) => o.pid !== undefined && o.pid > 1 && o.name && !o.ports.some((p) => p.system),
  );
  if (!owners.length) return null;
  return (
    <ActionPanel.Section title="Open to Other Machines">
      {owners.slice(0, 3).map((o) => (
        <Action
          key={o.pid}
          title={`End ${o.name} (Port ${o.ports[0].port})…`}
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          onAction={() => end(machine, { pid: o.pid!, name: o.name! }, false)}
        />
      ))}
    </ActionPanel.Section>
  );
}

/** `offered`: the helper action already comes first. */
function MoreActions({
  machine,
  live,
  offered,
  pinned,
}: {
  machine: MachineRef;
  live: Machine;
  offered: boolean;
  pinned: Pinned;
}) {
  const remote = machine !== "local";
  return (
    <>
      {/* High up, because Tinycast's menu shows five rows and no scroll bar. */}
      {remote && !offered && <HelperAction target={machine} hello={live.hello} onDone={live.restart} />}
      {remote && <TerminalAction target={machine} />}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={live.restart}
      />
      <ActionPanel.Section>
        <Action
          title="Show Machines"
          icon={Icon.HardDrive}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          onAction={() => openCommand("machines")}
        />
        <WidgetAction machine={machine} pinned={pinned} />
        {!remote && (
          <Action.Open
            title="Open Activity Monitor"
            icon={Icon.AppWindow}
            target="/System/Applications/Utilities/Activity Monitor.app"
          />
        )}
        {/* Rows, ping and the public address are the Dashboard's own settings. */}
        <Action title="Open Command Preferences" icon={Icon.Gear} onAction={openCommandPreferences} />
      </ActionPanel.Section>
    </>
  );
}

type Context = { machine?: string; name?: string; pane?: string };

export default function Dashboard({ launchContext }: LaunchProps<{ launchContext?: Context }>) {
  const { machines, save } = useSavedMachines();
  const { push } = useNavigation();
  const [prefs] = useState(readPrefs);
  const pinned = usePinned();
  const [first] = useState(() => launchContext ?? firstMachine());
  const [chosen, setChosen] = useState(launchContext?.machine ?? firstMachine()?.id ?? LOCAL);
  // Waits for the saved list, so opening a remote machine never starts with this Mac.
  const machine: MachineRef | undefined =
    chosen === LOCAL ? LOCAL : machines && (machines.find((m) => m.id === chosen) ?? LOCAL);
  // Only Tinycast draws its charts on the thread that scrolls. There, new readings wait as well.
  useScrollWatch(IS_TINYCAST);
  const live = useMachine(machine, { processLimit: 40, held: isScrolling });
  const { view: latest, status, frameMs, restart } = live;
  const asked = [...PANES, "history" as const].find((p) => p === launchContext?.pane);
  const [picked, setSelected] = useState<Pane | "history">(asked ?? "overview");
  const fits = (p: Pane | "history") => machine === LOCAL || p === "history" || !LOCAL_PANES.has(p);
  // After a switch to a machine that does not have the row.
  const selected = fits(picked) ? picked : "overview";
  const past = usePast(machine && (machine === LOCAL ? LOCAL : machine.id), selected === "history");
  const apps = useAppTraffic(machine === LOCAL && selected === "network", latest && valueOf(latest.snapshot.processes));
  const shows = (p: Pane) => fits(p) && (prefs.panes.has(p) || p === asked);
  const bluetooth = useBluetooth(shows("bluetooth"), selected === "bluetooth");
  const pings = usePings(selected === "ping", prefs.pingHost, machines);
  const publicIp = usePublicIp(prefs.publicIp, machine === LOCAL && selected === "network");
  const lan = useExtra(machine, "network", selected === "network", parseNetworkInfo);
  const energy = useExtra(machine, "power", selected === "power", parsePowerExtras);
  const ports = useExtra(machine, "ports", selected === "ports", parsePorts);
  const services = useExtra(machine, "services", selected === "services", parseServices);
  const containers = useExtra(machine, "containers", selected === "containers", parseContainers);
  const websites = useWebsites(shows("websites"), selected === "websites");
  const machineId = machine === undefined ? undefined : machine === LOCAL ? LOCAL : machine.id;
  // A small file, written once a minute by the background check.
  const traffic = useMemo(
    () => (selected === "network" && machineId ? trafficOf(machineId, Date.now()) : undefined),
    [selected, machineId, latest?.snapshot.receivedAt && Math.floor(latest.snapshot.receivedAt / 60_000)],
  );
  const tailscale = useTailscaleNode(useTailscale(selected === "system"), machine);
  const view = useMemo(() => {
    if (!latest) return undefined;
    const tracks = pings();
    updatePingScale(latest.scales, tracks, latest.snapshot.receivedAt);
    return {
      ...latest,
      apps,
      bluetooth,
      publicIp,
      pings: tracks,
      lan,
      energy,
      ports,
      services,
      containers,
      traffic,
      tailscale,
      websites,
    };
  }, [latest, apps, bluetooth, publicIp, lan, energy, ports, services, containers, traffic, tailscale?.node, websites]);
  const fix: ReactNode = machine && machine !== LOCAL && <FixAction target={machine} status={status} />;

  const choices = machineChoices(machines, chosen, first?.name);
  const dropdown =
    choices.length > 1 ? (
      <List.Dropdown tooltip="Switch Machine" value={machine === LOCAL ? LOCAL : chosen} onChange={setChosen}>
        {choices.map((c) => (
          <List.Dropdown.Item
            key={c.id}
            title={c.name}
            value={c.id}
            icon={c.id === LOCAL ? Icon.Desktop : Icon.HardDrive}
          />
        ))}
      </List.Dropdown>
    ) : undefined;

  if (!view) {
    const asks = status.kind === "approval";
    const failed = status.kind === "stale" || status.kind === "failed" ? status.problem : undefined;
    const name = machine ? nameOf(machine) : (first?.name ?? "");
    const again: Step = { title: "Try Again", icon: Icon.ArrowClockwise, run: restart };
    const others: Step = { title: "Show Machines", icon: Icon.HardDrive, run: () => openCommand("machines") };
    const remote = machine && machine !== LOCAL ? machine : undefined;
    const fix = remote && fixStep(remote, status);
    const edit: Step | undefined = remote && {
      title: "Edit Machine…",
      icon: Icon.Pencil,
      shortcut: Keyboard.Shortcut.Common.Edit,
      run: () => push(<MachineForm title={`Edit ${remote.name}`} initial={remote} onSave={save} />),
    };
    // Trying again cannot help while the name or the username is wrong.
    const wrong = /^(resolve|auth|username)$/.test(failed?.kind ?? "");
    return (
      <BlockedScreen
        kind={failed ? "problem" : asks ? "approval" : "waiting"}
        title={
          asks ? `${name} needs your approval` : (failed?.title ?? `Reading ${name === "This Mac" ? "this Mac" : name}`)
        }
        advice={asks ? APPROVAL_ADVICE : failed?.advice}
        steps={[fix, wrong && edit, again, others, !wrong && edit].filter((s) => !!s)}
        isLoading={!failed && !asks}
        dropdown={dropdown}
      />
    );
  }

  const address = publicIp?.ip?.v4 ?? publicIp?.ip?.v6;
  const lanInfo = valueOf(lan);
  const localAddress = lanInfo?.v4[0] ?? lanInfo?.v6[0];
  return (
    <List
      isShowingDetail
      selectedItemId={selected}
      onSelectionChange={(id) => id && setSelected(id as Pane | "history")}
      searchBarPlaceholder="Search metrics"
      searchBarAccessory={dropdown}
    >
      <List.Section title={nameOf(machine ?? LOCAL)} subtitle={statusText(status)}>
        {PANES.filter(shows).map((pane, i) => {
          const { value, level } = paneValue(pane, view);
          const shown = pane === selected;
          const sort = SORT[pane];
          const offer =
            machine && machine !== LOCAL && live.hello?.system === "Darwin" && needsHelper(pane, view.snapshot)
              ? { machine: machine.name, update: live.hello.helper === "outdated" }
              : undefined;
          return (
            <List.Item
              key={pane}
              id={pane}
              title={PANE_TITLE[pane]}
              icon={paneIcon(pane)}
              accessories={[levelText(value, level)]}
              detail={shown ? <PaneDetail pane={pane} view={view} frameMs={frameMs} offer={offer} /> : undefined}
              actions={
                <ActionPanel>
                  {shown && fix}
                  {/* The row's own actions come first: with nothing added, adding; after that, the list, then adding. */}
                  {pane === "websites" && shown && websites && !websites.list.length && (
                    <AddWebsiteAction websites={websites} />
                  )}
                  {pane === "websites" && shown && websites && websites.list.length > 0 && (
                    <>
                      <ShowWebsitesAction />
                      <AddWebsiteAction websites={websites} />
                    </>
                  )}
                  {pane === "containers" && shown && machine && !!valueOf(containers)?.list.length && (
                    <ShowContainersAction machine={machine} containers={valueOf(containers)!} />
                  )}
                  {shown && offer && machine && machine !== LOCAL && (
                    <HelperAction target={machine} hello={live.hello} onDone={restart} />
                  )}
                  {sort && (
                    <Action
                      title="Show Processes"
                      icon={Icon.List}
                      onAction={() =>
                        openCommand("processes", { sort, machine: chosen, name: nameOf(machine ?? LOCAL) })
                      }
                    />
                  )}
                  {(shown || !sort) && (
                    <Action
                      title={`Copy ${PANE_TITLE[pane]} Readings`}
                      icon={Icon.Clipboard}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      onAction={() => copyReadings(pane, view)}
                    />
                  )}
                  {pane === "network" && shown && localAddress && (
                    <Action.CopyToClipboard title="Copy Local IP Address" icon={Icon.Network} content={localAddress} />
                  )}
                  {pane === "network" && shown && address && (
                    <Action.CopyToClipboard title="Copy Public IP Address" icon={Icon.Globe} content={address} />
                  )}
                  {/* Tinycast rebuilds every row for each chart frame, so only the selected one carries all its actions. */}
                  {shown && machine && <MoreActions machine={machine} live={live} offered={!!offer} pinned={pinned} />}
                  {pane === "ports" && shown && machine && valueOf(ports) && (
                    <EndPortOwners machine={machine} ports={valueOf(ports)!} />
                  )}
                </ActionPanel>
              }
              keywords={i === 0 ? ["status", "problems"] : undefined}
            />
          );
        })}
        {(prefs.history || asked === "history") && (
          <List.Item
            id="history"
            title="History"
            icon={{ source: Icon.LineChart, tintColor: Color.SecondaryText }}
            accessories={[{ text: IS_TINYCAST ? "Raycast only" : RANGE[past.range].short }]}
            keywords={["alerts", "past", "week", "day", "hour"]}
            detail={
              selected === "history" ? (
                <HistoryDetail
                  past={past}
                  name={nameOf(machine ?? LOCAL)}
                  appearance={view.appearance}
                  unit={view.unit}
                />
              ) : undefined
            }
            actions={
              <ActionPanel>
                <HistoryActions past={past} />
                {selected === "history" && machine && (
                  <MoreActions machine={machine} live={live} offered={false} pinned={pinned} />
                )}
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
