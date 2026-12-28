// Processes: everything running on this Mac or a remote machine, sorted by what it uses, with a way to end it.
import { Action, ActionPanel, Color, Icon, Keyboard, type LaunchProps, List } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { emptyIcon } from "./charts/notice";
import { HOLD_MS, Hold } from "./core/hold";
import { SORT_TITLE, type SortKey, amountText, appBundle, isSortKey, listProcesses } from "./core/process-list";
import { type Process, valueOf } from "./core/snapshot";
import { APPROVAL_ADVICE, BlockedScreen, type Step } from "./ui/blocked";
import { fixStep, install } from "./ui/machine-actions";
import { LOCAL, machineChoices, parseViewId, viewId, viewTitle } from "./ui/machine-dropdown";
import { type MachineRef, nameOf, statusText, useMachine } from "./ui/use-machine";
import { firstMachine, readPrefs } from "./ui/prefs";
import { useScrollWatch } from "./ui/scrolling";
import { end } from "./ui/end-process";
import { useMacs, useSavedMachines } from "./ui/use-saved-machines";
import { openCommand } from "./ui/open-command";

/** The helper's own cap. Rows on screen are fewer; a search looks through all of them. */
const READ_LIMIT = 2000;
const SHOW_LIMIT = 100;

const showMachines = () => openCommand("machines");
const MachinesAction = () => (
  <Action
    title="Show Machines"
    icon={Icon.HardDrive}
    shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
    onAction={showMachines}
  />
);

type RowProps = {
  p: Process;
  sort: SortKey;
  machine: MachineRef;
  paused: boolean;
  onPause: () => void;
};

function Row({ p, sort, machine, paused, onPause }: RowProps) {
  // Paths on another machine lead nowhere here.
  const here = machine === "local";
  const bundle = here ? appBundle(p.path) : undefined;
  const extra: SortKey[] = sort === "cpu" ? ["memory"] : sort === "memory" ? ["cpu"] : ["cpu", "memory"];
  return (
    <List.Item
      id={String(p.pid)}
      title={p.name}
      subtitle={p.user}
      icon={bundle ? { fileIcon: bundle } : { source: Icon.Terminal, tintColor: Color.SecondaryText }}
      accessories={[
        ...extra.map((key) => ({ text: amountText(p, key), tooltip: SORT_TITLE[key] })),
        { text: { value: amountText(p, sort), color: Color.PrimaryText }, tooltip: SORT_TITLE[sort] },
      ]}
      actions={
        <ActionPanel>
          <Action
            title="End Process"
            icon={Icon.XMarkCircle}
            style={Action.Style.Destructive}
            onAction={() => end(machine, p, false)}
          />
          {/* Second, where ⌘↵ lands: something safe. */}
          <Action.CopyToClipboard
            title="Copy Process ID"
            content={String(p.pid)}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <ActionPanel.Section>
            <Action
              title={paused ? "Resume Updates" : "Pause Updates"}
              icon={paused ? Icon.Play : Icon.Pause}
              shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
              onAction={onPause}
            />
            <MachinesAction />
            {p.path && (
              <Action.CopyToClipboard title="Copy Path" content={p.path} shortcut={Keyboard.Shortcut.Common.CopyPath} />
            )}
            {here && p.path && <Action.ShowInFinder path={bundle ?? p.path} />}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Force Quit Process"
              icon={Icon.ExclamationMark}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => end(machine, p, true)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

type Context = { sort?: string; machine?: string; name?: string };

export default function Processes({ launchContext }: LaunchProps<{ launchContext?: Context }>) {
  const asked = isSortKey(launchContext?.sort) ? launchContext.sort : undefined;
  const [wanted, setWanted] = useState<SortKey>(() => asked ?? readPrefs().firstSort);
  const [search, setSearch] = useState("");
  const [paused, setPaused] = useState(false);
  const hold = useRef(new Hold());
  const [still, setStill] = useState(false);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const free = () => {
    clearTimeout(wait.current);
    hold.current.release();
    setStill(false);
  };
  useEffect(() => () => clearTimeout(wait.current), []);
  const holdForAWhile = () => {
    setStill(true);
    clearTimeout(wait.current);
    wait.current = setTimeout(free, HOLD_MS);
  };
  useScrollWatch(true, (scrolling) => {
    hold.current.scrolled(scrolling, Date.now());
    clearTimeout(wait.current);
    // Said only afterwards: drawing the list again right now would make the scroll stutter.
    if (!scrolling) holdForAWhile();
  });
  const { machines } = useSavedMachines();
  const [first] = useState(() => launchContext ?? firstMachine());
  const [chosen, setChosen] = useState(launchContext?.machine ?? firstMachine()?.id ?? LOCAL);
  const machine: MachineRef | undefined =
    chosen === "local" ? "local" : machines && (machines.find((m) => m.id === chosen) ?? "local");
  const { view, status, hello, restart } = useMachine(machine, {
    processLimit: READ_LIMIT,
    held: () => paused || hold.current.active(Date.now()),
    onShow: () => hold.current.landed(Date.now()),
  });

  // Each process's GPU and disk use is measured by the helper only, and the helper runs on Macs only.
  const macs = useMacs(machines);
  // Kept for as long as the command is open: an item may not leave the dropdown while it is the chosen one.
  const full = useRef(new Set([LOCAL]));
  for (const id of macs) full.current.add(id);
  if (hello?.system === "Darwin") full.current.add(chosen);
  const keysOf = (id: string) =>
    (Object.keys(SORT_TITLE) as SortKey[]).filter((k) => full.current.has(id) || k === "cpu" || k === "memory");
  const sort = wanted === "memory" || full.current.has(chosen) ? wanted : "cpu";
  const current = machine === LOCAL ? LOCAL : chosen;
  const choices = machineChoices(machines, chosen, first?.name);
  const all = view && valueOf(view.snapshot.processes);
  const rows = useMemo(() => listProcesses(all ?? [], sort, search, SHOW_LIMIT), [all, sort, search]);
  // The key is named here because the list is where it is needed, and the Actions menu is easy to miss.
  const pace = paused ? "paused, ⇧⌘U to resume" : still ? "still while you choose" : "⇧⌘U to pause";

  const asks = !all && status.kind === "approval";
  const failed = !all && (status.kind === "failed" || status.kind === "stale") ? status.problem : undefined;
  const dropdown = (
    <List.Dropdown
      tooltip={choices.length > 1 ? "Machine and Sorting" : "Sorting"}
      value={viewId(current, sort)}
      onChange={(value) => {
        const next = parseViewId(value);
        if (!next) return;
        free();
        setWanted(next.sort);
        if (next.machine === chosen) return;
        setPaused(false);
        setChosen(next.machine);
      }}
    >
      {choices.map((c) => (
        <List.Dropdown.Section key={c.id}>
          {keysOf(c.id).map((key) => (
            <List.Dropdown.Item
              key={key}
              title={viewTitle(choices, c, key)}
              value={viewId(c.id, key)}
              icon={c.id === LOCAL ? Icon.Desktop : Icon.HardDrive}
            />
          ))}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );

  const lacksHelper = !!hello && hello.helper !== "current" && (sort === "gpu" || sort === "disk");
  const blocked = asks || !!failed || lacksHelper;
  // The list comes back with an empty search field.
  useEffect(() => {
    if (blocked) setSearch("");
  }, [blocked]);

  const remote = machine && machine !== LOCAL ? machine : undefined;
  const again: Step = { title: "Try Again", icon: Icon.ArrowClockwise, run: restart };
  const others: Step = { title: "Show Machines", icon: Icon.HardDrive, run: showMachines };
  if (asks || failed)
    return (
      <BlockedScreen
        kind={failed ? "problem" : "approval"}
        title={failed?.title ?? `${nameOf(machine ?? LOCAL)} needs your approval`}
        advice={failed?.advice ?? APPROVAL_ADVICE}
        steps={[remote && fixStep(remote, status), again, others].filter((s) => !!s)}
        dropdown={dropdown}
      />
    );
  if (remote && lacksHelper) {
    const update = hello?.helper === "outdated";
    return (
      <BlockedScreen
        kind="helper"
        title={`Sorting by ${SORT_TITLE[sort]} needs the helper`}
        advice={`The commands built into ${remote.name} do not say how much each process uses. The helper does.`}
        steps={[
          {
            title: update ? "Update Helper…" : "Install Helper…",
            icon: Icon.Download,
            run: () => install(remote, update, restart),
          },
          { title: "Sort by CPU", icon: Icon.List, run: () => setWanted("cpu") },
        ]}
        dropdown={dropdown}
      />
    );
  }
  return (
    <List
      isLoading={!all}
      filtering={false}
      onSearchTextChange={setSearch}
      onSelectionChange={(id) => {
        const index = rows.findIndex((p) => String(p.pid) === id);
        if (index < 0 || !hold.current.selected(index, Date.now())) return;
        holdForAWhile();
      }}
      searchBarPlaceholder="Search by name, process ID or user"
      searchBarAccessory={dropdown}
    >
      <List.EmptyView
        icon={all ? Icon.MagnifyingGlass : emptyIcon("waiting")}
        title={all ? "No matching processes" : "Reading processes"}
        description={all ? "Clear search to see all processes" : undefined}
      />
      {machine && (
        <List.Section
          title={nameOf(machine)}
          subtitle={
            [all && `${all.length} processes`, statusText(status), all && pace].filter(Boolean).join(", ") || undefined
          }
        >
          {rows.map((p) => (
            <Row key={p.pid} p={p} sort={sort} machine={machine} paused={paused} onPause={() => setPaused((x) => !x)} />
          ))}
        </List.Section>
      )}
    </List>
  );
}
