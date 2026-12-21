// The Containers row's list: each container with its logs, start, stop and restart, on this Mac or over SSH. Stopping
// asks first.
import { Action, ActionPanel, Alert, Color, Detail, Icon, List, Toast, confirmAlert, showToast } from "@raycast/api";
import { useEffect, useState } from "react";
import { memorySize, percent } from "../core/format";
import { valueOf } from "../core/snapshot";
import { shortName } from "../core/widget-data";
import { type Container, type Containers, ENGINE_NAME, parseContainers } from "../parsers/containers";
import { type ContainerVerb, containerResult, containerScript } from "../remote/extras.sh";
import { runWithInput } from "../sources/lines";
import { runRemoteScript } from "../sources/ssh";
import { useExtra } from "./use-extra";
import { type MachineRef, nameOf } from "./use-machine";

const isUp = (c: Container) => c.state === "running" || c.state === "restarting" || c.state === "paused";

async function runVerb(machine: MachineRef, x: Containers, verb: ContainerVerb, c: Container) {
  const script = containerScript(x.engine, verb, c.id);
  const timeout = verb === "logs" ? 15_000 : 40_000;
  if (machine === "local") {
    const r = await runWithInput("/bin/sh", ["-s"], script, timeout);
    return r.timedOut ? { ok: false, text: `${ENGINE_NAME[x.engine]} did not answer` } : containerResult(r.stdout);
  }
  const out = await runRemoteScript(machine, script, timeout);
  return typeof out === "string" ? containerResult(out) : { ok: false, text: out.title };
}

const PAST: Record<Exclude<ContainerVerb, "logs">, [string, string]> = {
  start: ["Starting", "Started"],
  stop: ["Stopping", "Stopped"],
  restart: ["Restarting", "Restarted"],
};

async function change(machine: MachineRef, x: Containers, verb: Exclude<ContainerVerb, "logs">, c: Container) {
  const where = nameOf(machine);
  if (verb !== "start") {
    const ok = await confirmAlert({
      title: `${verb === "stop" ? "Stop" : "Restart"} ${c.name} on ${where}?`,
      message: "Its programs are asked to quit, and ended after 10 seconds.",
      icon: { source: Icon.Box, tintColor: Color.Red },
      primaryAction: { title: verb === "stop" ? "Stop" : "Restart", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
  }
  const [doing, done] = PAST[verb];
  const toast = await showToast({ style: Toast.Style.Animated, title: `${doing} ${shortName(c.name, 16)}` });
  const r = await runVerb(machine, x, verb, c);
  toast.style = r.ok ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = r.ok ? `${done} ${shortName(c.name, 16)}` : `Could not ${verb} ${shortName(c.name, 14)}`;
  // The engine says why it refused in its last line.
  const reason = r.text.split("\n").pop() ?? "";
  toast.message = r.ok ? "Updates in seconds" : reason.length > 40 ? "See its logs" : reason;
}

function Logs({ machine, x, c }: { machine: MachineRef; x: Containers; c: Container }) {
  const [text, setText] = useState<string>();
  const read = () =>
    runVerb(machine, x, "logs", c).then((r) =>
      setText(r.text || (r.ok ? "No logs yet" : "The logs could not be read")),
    );
  useEffect(() => void read(), []);
  return (
    <Detail
      isLoading={text === undefined}
      navigationTitle={`${c.name} on ${nameOf(machine)}`}
      // The last lines, newest at the bottom, as the engine gives them.
      markdown={text === undefined ? "" : `\`\`\`\n${text.replace(/```/g, "'''")}\n\`\`\``}
      actions={
        <ActionPanel>
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={() => void read()} />
          {text && <Action.CopyToClipboard title="Copy Logs" content={text} />}
        </ActionPanel>
      }
    />
  );
}

const memoryText = (c: Container) => (c.memoryBytes === undefined ? undefined : memorySize(c.memoryBytes));

/** One container: its logs, and the changes that fit its state. */
function ContainerItem({ machine, x, c }: { machine: MachineRef; x: Containers; c: Container }) {
  const up = isUp(c);
  const failed = !up && (c.exitCode !== undefined || c.state === "dead");
  return (
    <List.Item
      title={c.name}
      subtitle={c.image}
      icon={{ source: Icon.Box, tintColor: up ? Color.Green : failed ? Color.Orange : Color.SecondaryText }}
      accessories={
        c.state === "running"
          ? [
              ...(c.cpu === undefined ? [] : [{ text: `${percent(c.cpu)} CPU` }]),
              ...(memoryText(c) ? [{ text: memoryText(c) }] : []),
            ]
          : [{ text: c.status }]
      }
      actions={
        <ActionPanel>
          <Action.Push title="Show Logs" icon={Icon.Document} target={<Logs machine={machine} x={x} c={c} />} />
          {!up && <Action title="Start Container" icon={Icon.Play} onAction={() => change(machine, x, "start", c)} />}
          <Action.CopyToClipboard title="Copy Container ID" content={c.id} />
          {/* Last, as every action that ends something. */}
          {up && (
            <Action
              title="Restart Container"
              icon={Icon.ArrowClockwise}
              style={Action.Style.Destructive}
              onAction={() => change(machine, x, "restart", c)}
            />
          )}
          {up && (
            <Action
              title="Stop Container"
              icon={Icon.Stop}
              style={Action.Style.Destructive}
              onAction={() => change(machine, x, "stop", c)}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

/** Every container, kept fresh while open, so a stop or start shows within a few seconds. */
function ContainerList({ machine, first }: { machine: MachineRef; first: Containers }) {
  const reading = useExtra(machine, "containers", true, parseContainers);
  // Until the first fresh answer, the Dashboard's; after that, empty with the reason if the engine stopped answering.
  const x = reading === undefined ? first : (valueOf(reading) ?? { ...first, list: [] });
  const up = x.list.filter(isUp);
  const down = x.list.filter((c) => !isUp(c));
  return (
    <List
      navigationTitle={`Containers on ${nameOf(machine)}`}
      searchBarPlaceholder="Search containers"
      isLoading={reading === undefined}
    >
      {reading && !reading.ok && (
        <List.EmptyView
          title={reading.reason}
          description="Start Docker or Podman, or check connection"
          icon={Icon.Box}
        />
      )}
      <List.Section title="Running">
        {up.map((c) => (
          <ContainerItem key={c.id} machine={machine} x={x} c={c} />
        ))}
      </List.Section>
      <List.Section title="Stopped">
        {down.map((c) => (
          <ContainerItem key={c.id} machine={machine} x={x} c={c} />
        ))}
      </List.Section>
    </List>
  );
}

/** Opens the list, where each container has its own actions: Tinycast flattens submenus into one menu. */
export function ShowContainersAction({ machine, containers }: { machine: MachineRef; containers: Containers }) {
  return (
    <Action.Push
      title="Show Containers"
      icon={Icon.Box}
      target={<ContainerList machine={machine} first={containers} />}
    />
  );
}
