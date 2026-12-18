// Raycast widget: every machine as the background check last saw it. It reads files only and never connects to anything.
import { Action, ActionPanel, Color, Icon, LaunchType, LocalStorage, Widget, launchCommand } from "@raycast/api";
import { useEffect, useState } from "react";
import { problems } from "../alerts/problems";
import { CONFIRM, confirmed } from "../alerts/watch";
import { type MachineLine, machineLine } from "../core/widget-data";
import { parseMachines } from "../remote/target";
import { isBackgroundOff } from "../store/background";
import { latest, steady, watchStates } from "../store/readings";
import { startRecording } from "../ui/history-pane";
import { levelText } from "../ui/launcher";
import { readPrefs } from "../ui/prefs";

/** The check writes once a minute. */
const LOOK_MS = 10_000;

type Row = MachineLine & { id: string; name: string; seen: boolean };

async function readRows(): Promise<Row[]> {
  const { unit, limits } = readPrefs();
  const states = watchStates();
  const saved = parseMachines(await LocalStorage.getItem<string>("machines"));
  return [{ id: "local", name: "This Mac" }, ...saved].map(({ id, name }) => {
    const last = latest(id);
    const s = last?.snapshot;
    const lasting = s
      ? confirmed(problems(s, steady(s), unit, limits), states[id], id === "local" ? CONFIRM.local : CONFIRM.remote)
      : [];
    return { id, name, seen: !!last, ...machineLine({ ...last, problems: lasting, now: Date.now() }) };
  });
}

export default function MachinesWidget() {
  const [rows, setRows] = useState<Row[]>();
  const [off, setOff] = useState(false);
  useEffect(() => {
    const read = () => {
      isBackgroundOff().then(setOff);
      readRows().then(setRows, () => setRows((old) => old ?? []));
    };
    read();
    const timer = setInterval(read, LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  // Before the first check, or while it is off, there is nothing to list, only the way to start it.
  const checked = !off && rows?.some((r) => r.seen) ? rows : [];
  const open = (name: string, context?: Record<string, string>) =>
    launchCommand({ name, type: LaunchType.UserInitiated, context });
  return (
    <Widget.List
      isLoading={!rows}
      layout="rows"
      actions={
        <ActionPanel>
          {rows && !checked.length && (
            <Action title="Turn on Background Check" icon={Icon.Clock} onAction={startRecording} />
          )}
          <Action title="Show Machines" icon={Icon.HardDrive} onAction={() => open("machines")} />
        </ActionPanel>
      }
    >
      {checked.map((r) => (
        <Widget.List.Item
          key={r.id}
          id={r.id}
          title={r.name}
          icon={{ source: r.id === "local" ? Icon.Desktop : Icon.HardDrive, tintColor: Color.SecondaryText }}
          accessories={[{ ...(levelText(r.text, r.level) as Widget.Accessory), tooltip: r.note }]}
          actions={
            <ActionPanel>
              <Action
                title="Open Dashboard"
                icon={Icon.Gauge}
                onAction={() => open("dashboard", { machine: r.id, name: r.name })}
              />
              <Action title="Show Machines" icon={Icon.HardDrive} onAction={() => open("machines")} />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={off ? "Background check is off" : "Nothing checked yet"}
        subtitle="Press Return to check every minute"
      />
    </Widget.List>
  );
}
