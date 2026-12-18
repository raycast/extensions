// Machines: the state of this Mac and every added machine at once, and the ones that could be added.
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { levels, mainVolume, problems } from "./alerts/problems";
import type { Level } from "./charts/theme";
import type { View } from "./core/panes";
import { percent } from "./core/format";
import { valueOf } from "./core/snapshot";
import { type Target, addressText } from "./remote/target";
import type { Status } from "./sources/live";
import { forgetMachine } from "./store/log-files";
import { type First, firstMachine, setFirstMachine } from "./ui/prefs";
import { levelTag, levelText } from "./ui/launcher";
import { FixAction, HelperAction, TerminalAction } from "./ui/machine-actions";
import { MachineForm } from "./ui/machine-form";
import { type MachineRef, nameOf, statusText, useMachine } from "./ui/use-machine";
import { type Found, discover, useSavedMachines } from "./ui/use-saved-machines";
import { type TailscaleNode, type TailscaleState, expiryLevel, expiryWarning, pathText } from "./remote/tailscale";
import { useTailscale, useTailscaleNode } from "./ui/use-tailscale";

/** Every machine at once, so each is read less often than on its own screen. */
const PACE = { intervalSec: 3, ticks: 10 };

const open = (name: string, machine: MachineRef) =>
  launchCommand({
    name,
    type: LaunchType.UserInitiated,
    context: { machine: machine === "local" ? "local" : machine.id, name: nameOf(machine) },
  });

/** The worst problem first, then the three figures that matter on any machine. */
function accessories(view: View | undefined, status: Status): List.Item.Accessory[] {
  const note = statusText(status);
  const trouble = status.kind === "failed" || status.kind === "approval" || (status.kind === "stale" && status.problem);
  const state: List.Item.Accessory[] = !note ? [] : trouble ? [levelTag(note, "high")] : [{ text: note }];
  // Old figures would pass for current ones in a list this short.
  if (!view || status.kind !== "live") return state;
  const { snapshot: s, history: h } = view;
  const level = levels(s, h, view.limits);
  const worst = problems(s, h, view.unit, view.limits)[0];
  const cpu = valueOf(s.cpu);
  const memory = valueOf(s.memory);
  const disk = mainVolume(valueOf(s.volumes), view.limits);
  const figure = (name: string, value: number | undefined, l: Level): List.Item.Accessory[] =>
    value === undefined ? [] : [levelText(`${name} ${percent(value)}`, l)];
  return [
    ...(worst ? [{ ...levelTag(worst.title, worst.level), tooltip: worst.detail }] : []),
    ...figure("CPU", cpu?.usage, level.cpu),
    ...figure("Memory", memory && (memory.used / memory.total) * 100, level.memory),
    ...figure("Disk", disk && (disk.used / disk.total) * 100, level.disk),
  ];
}

/** Only what needs a look: a relayed link, which is slower, and a key that is about to expire. */
function tailscaleTags(node: TailscaleNode | undefined): List.Item.Accessory[] {
  if (!node) return [];
  const now = Date.now();
  const tags: List.Item.Accessory[] = [];
  if (node.path.kind === "relay")
    tags.push({
      tag: { value: "Relayed", color: Color.SecondaryText },
      tooltip: `${pathText(node.path)}: slower than a direct link`,
    });
  const warning = expiryWarning(node.keyExpiry, now);
  if (warning) tags.push({ ...levelTag(warning, expiryLevel(node.keyExpiry, now)), tooltip: "Tailscale key" });
  return tags;
}

type Edit = {
  onAdd: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
  several: boolean;
  first: boolean;
  onFirst: () => void;
};

function MachineRow({
  machine,
  tailscale,
  onAdd,
  onEdit,
  onRemove,
  first,
  several,
  onFirst,
}: { machine: MachineRef; tailscale?: TailscaleState } & Edit) {
  const { view, status, hello, restart } = useMachine(machine, { processLimit: 40, pace: PACE });
  const node = useTailscaleNode(tailscale, machine)?.node;
  const remote = machine === "local" ? undefined : machine;
  return (
    <List.Item
      id={remote?.id ?? "local"}
      title={nameOf(machine)}
      subtitle={remote && addressText(remote) !== remote.name ? addressText(remote) : undefined}
      icon={{ source: remote ? Icon.HardDrive : Icon.Desktop, tintColor: Color.SecondaryText }}
      accessories={[
        ...(first && several ? [{ icon: Icon.Star, tooltip: "Statglass opens with this machine" }] : []),
        ...tailscaleTags(node),
        ...accessories(view, status),
      ]}
      actions={
        <ActionPanel>
          {remote && <FixAction target={remote} status={status} onEdit={onEdit} />}
          <Action title="Open Dashboard" icon={Icon.Gauge} onAction={() => open("dashboard", machine)} />
          <Action title="Show Processes" icon={Icon.List} onAction={() => open("processes", machine)} />
          {/* High up, because Tinycast's menu shows five rows and no scroll bar. */}
          {remote && <TerminalAction target={remote} />}
          {remote && <HelperAction target={remote} hello={hello} onDone={restart} />}
          <Action
            title={status.kind === "failed" ? "Try Again" : "Refresh"}
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={restart}
          />
          <ActionPanel.Section>
            {!first && <Action title="Open This Machine First" icon={Icon.Star} onAction={onFirst} />}
            <Action title="Add Machine…" icon={Icon.Plus} shortcut={Keyboard.Shortcut.Common.New} onAction={onAdd} />
            {onEdit && (
              <Action
                title="Edit Machine…"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                onAction={onEdit}
              />
            )}
            {onRemove && (
              <Action
                title="Remove Machine…"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={onRemove}
              />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export default function Machines() {
  const { machines, save, remove } = useSavedMachines();
  const [found, setFound] = useState<Found[]>();
  const tailscale = useTailscale(true);
  const { push } = useNavigation();
  useEffect(() => {
    discover().then(setFound, () => setFound([]));
  }, []);

  const taken = new Set(machines?.flatMap((m) => [m.id, m.host]));
  const offers = machines && found?.filter((f) => !taken.has(f.id) && !taken.has(f.host));
  const add = (initial?: Target) => push(<MachineForm title="Add Machine" initial={initial} onSave={save} />);
  const plain = ({ id, name, host }: Found): Target => ({ id, name, host });
  const [first, setFirst] = useState(firstMachine);
  const openFirst = (next: First | undefined) => {
    setFirstMachine(next);
    setFirst(next);
  };
  const confirmRemove = async (m: Target) => {
    const ok = await confirmAlert({
      title: `Remove ${m.name}?`,
      message: "Deletes saved history here. Nothing changes on the machine. Remove its helper first if installed.",
      icon: Icon.Trash,
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    await remove(m.id);
    forgetMachine(m.id);
    if (first?.id === m.id) openFirst(undefined);
    await showToast({ style: Toast.Style.Success, title: `Removed ${m.name}` });
  };

  return (
    <List isLoading={!machines || !found} searchBarPlaceholder="Search machines">
      <List.Section title="Your Machines">
        <MachineRow
          machine="local"
          tailscale={tailscale}
          onAdd={() => add()}
          several={!!machines?.length}
          first={!!machines && !machines.some((m) => m.id === first?.id)}
          onFirst={() => openFirst(undefined)}
        />
        {machines?.map((m) => (
          <MachineRow
            key={m.id}
            machine={m}
            tailscale={tailscale}
            several
            first={first?.id === m.id}
            onFirst={() => openFirst({ id: m.id, name: m.name })}
            onAdd={() => add()}
            onEdit={() => push(<MachineForm title={`Edit ${m.name}`} initial={m} onSave={save} />)}
            onRemove={() => confirmRemove(m)}
          />
        ))}
      </List.Section>
      <List.Section title="Found on This Mac" subtitle="Not connected until you add them">
        {offers?.map((f) => (
          <List.Item
            key={f.id}
            id={f.id}
            title={f.name}
            subtitle={f.host === f.name ? undefined : f.host}
            icon={{ source: Icon.Plus, tintColor: Color.SecondaryText }}
            accessories={[...(f.offline ? [{ text: "Offline" }] : []), { text: f.from }]}
            actions={
              <ActionPanel>
                <Action
                  title="Add Machine"
                  icon={Icon.Plus}
                  onAction={async () => {
                    await save(plain(f));
                    await showToast({ style: Toast.Style.Success, title: `Added ${f.name}` });
                  }}
                />
                <Action title="Add with Changes…" icon={Icon.Pencil} onAction={() => add(plain(f))} />
                <Action
                  title="Add Another Machine…"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  onAction={() => add()}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
