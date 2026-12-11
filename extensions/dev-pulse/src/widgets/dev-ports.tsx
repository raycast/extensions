import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  Toast,
  Widget,
  confirmAlert,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { homedir } from "node:os";
import { basename } from "node:path";
import { errorMessage, run } from "../lib/util";

type Scope = "local" | "all" | "address";

type Listener = {
  port: number;
  pid: number;
  command: string;
  cwd: string;
  scope: Scope;
  host: string;
  startedAt: string;
};

const LSOF = "/usr/sbin/lsof";
const PS = "/bin/ps";
// lsof exits 1 when nothing matches, which for these queries just means "none".
const LSOF_OK = { okExitCodes: [1] };
const MAX_ITEMS = 12;
const STOP_WAIT_MS = 3000;

function parseFields(output: string): Array<Record<string, string>> {
  const records: Array<Record<string, string>> = [];
  let pid = "";
  let command = "";
  for (const line of output.split("\n")) {
    const tag = line[0];
    const value = line.slice(1);
    if (tag === "p") {
      pid = value;
      command = "";
    } else if (tag === "c") {
      command = value;
    } else if (tag === "n") {
      records.push({ pid, command, name: value });
    }
  }
  return records;
}

function classify(address: string): { scope: Scope; host: string } {
  if (address === "*" || address === "0.0.0.0" || address === "[::]") return { scope: "all", host: "localhost" };
  if (/^(127\.|\[::1\]$|localhost$)/.test(address)) return { scope: "local", host: "localhost" };
  return { scope: "address", host: address };
}

const SCOPE_RANK: Record<Scope, number> = { all: 0, local: 1, address: 2 };

async function loadListeners(minPort: number, showSystem: boolean): Promise<Listener[]> {
  const listening = parseFields(await run(LSOF, ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"], LSOF_OK));

  const byPort = new Map<number, Listener>();
  for (const r of listening) {
    const match = /^(.*):(\d+)$/.exec(r.name);
    if (!match) continue;
    const port = Number(match[2]);
    if (port < minPort) continue;
    const bind = classify(match[1]);
    const existing = byPort.get(port);
    // A port bound on several addresses is reported once, using its widest bind.
    if (!existing || SCOPE_RANK[bind.scope] < SCOPE_RANK[existing.scope]) {
      byPort.set(port, { port, pid: Number(r.pid), command: r.command, cwd: "", startedAt: "", ...bind });
    }
  }
  if (byPort.size === 0) return [];

  const pids = [...new Set([...byPort.values()].map((l) => l.pid))];
  const cwds = new Map<number, string>();
  const cwdOutput = await run(LSOF, ["-a", "-d", "cwd", "-p", pids.join(","), "-Fpn"], LSOF_OK);
  for (const r of parseFields(cwdOutput)) cwds.set(Number(r.pid), r.name);
  const starts = await startTimes(pids);

  return [...byPort.values()]
    .map((l) => ({ ...l, cwd: cwds.get(l.pid) ?? "", startedAt: starts.get(l.pid) ?? "" }))
    .filter((l) => showSystem || (l.cwd !== "" && l.cwd !== "/"))
    .sort((a, b) => a.port - b.port);
}

// A PID plus its start time identifies one process; a reused PID gets a different start time.
async function startTimes(pids: number[]): Promise<Map<number, string>> {
  const out = await run(PS, ["-o", "pid=,lstart=", "-p", pids.join(",")], { okExitCodes: [1] });
  const starts = new Map<number, string>();
  for (const line of out.split("\n")) {
    const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(line);
    if (match) starts.set(Number(match[1]), match[2]);
  }
  return starts;
}

async function isSameProcess(l: Listener): Promise<boolean> {
  if (!l.startedAt) return false;
  return (await startTimes([l.pid])).get(l.pid) === l.startedAt;
}

async function stillListening(l: Listener): Promise<boolean> {
  const out = await run(LSOF, ["-nP", "-a", "-p", String(l.pid), `-iTCP:${l.port}`, "-sTCP:LISTEN", "-t"], LSOF_OK);
  return out.split("\n").includes(String(l.pid));
}

async function waitUntilStopped(ports: Listener[]): Promise<Set<number>> {
  const pending = new Set(ports.map((l) => l.port));
  const deadline = Date.now() + STOP_WAIT_MS;
  while (pending.size > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 250));
    for (const l of ports) {
      if (pending.has(l.port) && !(await stillListening(l))) pending.delete(l.port);
    }
  }
  return pending;
}

type StopResult = "stopped" | "running" | "gone" | "denied";

// Signals each process once, even when it serves several of the selected ports.
async function stopProcess(ports: Listener[]): Promise<Map<number, StopResult>> {
  const results = new Map<number, StopResult>();
  const setAll = (r: StopResult, list: Listener[]) => list.forEach((l) => results.set(l.port, r));
  const { pid } = ports[0];

  const owned: Listener[] = [];
  if (await isSameProcess(ports[0])) {
    for (const l of ports) {
      if (await stillListening(l)) owned.push(l);
      else results.set(l.port, "gone");
    }
  } else {
    setAll("gone", ports);
  }
  if (owned.length === 0) return results;

  try {
    process.kill(pid, "SIGTERM");
  } catch (e) {
    setAll((e as NodeJS.ErrnoException).code === "ESRCH" ? "gone" : "denied", owned);
    return results;
  }
  const stillUp = await waitUntilStopped(owned);
  for (const l of owned) results.set(l.port, stillUp.has(l.port) ? "running" : "stopped");
  return results;
}

function scopeLabel(l: Listener): string {
  if (l.scope === "local") return "this Mac only";
  if (l.scope === "all") return "all interfaces";
  return `only ${l.host}`;
}

function projectLabel(cwd: string): string {
  if (!cwd || cwd === "/") return "system";
  if (cwd === homedir()) return "~";
  return basename(cwd);
}

export default function DevPorts() {
  const prefs = getPreferenceValues<Preferences.Widgets.DevPorts>();
  const minPort = Number(prefs.minPort) || 1024;
  const showSystem = prefs.showSystem ?? false;
  const confirmStop = prefs.confirmStop ?? true;
  const clickStops = prefs.clickAction === "stop";
  const { data, isLoading, error, revalidate } = useCachedPromise(loadListeners, [minPort, showSystem]);
  const listeners = (data ?? []).slice(0, MAX_ITEMS);

  async function stop(targets: Listener[]) {
    if (targets.length === 0) return;
    if (confirmStop) {
      const ok = await confirmAlert({
        title:
          targets.length === 1
            ? `Stop ${targets[0].command} on :${targets[0].port}?`
            : `Stop ${targets.map((l) => `:${l.port}`).join(", ")}?`,
        message: targets.map((l) => `:${l.port}  ${l.command} (pid ${l.pid})  ${l.cwd || "unknown folder"}`).join("\n"),
        primaryAction: { title: "Stop", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: "Stopping…" });
    const byPid = new Map<number, Listener[]>();
    for (const l of targets) byPid.set(l.pid, [...(byPid.get(l.pid) ?? []), l]);
    const outcomes = new Map<number, StopResult>();
    for (const group of await Promise.all([...byPid.values()].map(stopProcess))) {
      group.forEach((r, port) => outcomes.set(port, r));
    }
    const results = targets.map((l) => ({ l, result: outcomes.get(l.port) ?? "gone" }));
    const ports = (r: string) =>
      results
        .filter((x) => x.result === r)
        .map((x) => `:${x.l.port}`)
        .join(", ");

    const problems = [
      ports("running") && `${ports("running")} still running`,
      ports("denied") && `${ports("denied")} not permitted`,
      ports("gone") && `${ports("gone")} already gone or reassigned`,
    ].filter(Boolean);
    if (problems.length === 0) {
      toast.style = Toast.Style.Success;
      toast.title = `Stopped ${ports("stopped")}`;
    } else {
      toast.style = ports("stopped") ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = ports("stopped") ? `Stopped ${ports("stopped")}` : "Nothing stopped";
      toast.message = problems.join(" · ");
    }
    await revalidate();
  }

  const stopShortcut: Keyboard.Shortcut = { modifiers: ["ctrl"], key: "x" };

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {listeners.length > 0 ? (
            <ActionPanel.Submenu title="Stop Process" icon={Icon.Stop}>
              {listeners.map((l) => (
                <Action
                  key={l.port}
                  title={`:${l.port}  ${l.command} · ${projectLabel(l.cwd)}`}
                  icon={Icon.Stop}
                  style={Action.Style.Destructive}
                  onAction={() => stop([l])}
                />
              ))}
            </ActionPanel.Submenu>
          ) : null}
          {listeners.length > 1 ? (
            <Action
              title={`Stop All ${listeners.length}`}
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              onAction={() => stop(listeners)}
            />
          ) : null}
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't list ports" subtitle={errorMessage(error)} />
      ) : (
        <Widget.EmptyState title="No dev servers" subtitle={`Nothing listening on port ${minPort} or above`} />
      )}
      {listeners.map((l) => {
        const url = `http://${l.host}:${l.port}`;
        const stopAction = (
          <Action
            key="stop"
            title={`Stop :${l.port}`}
            icon={Icon.Stop}
            style={Action.Style.Destructive}
            shortcut={stopShortcut}
            onAction={() => stop([l])}
          />
        );
        const openAction = <Action.OpenInBrowser key="open" url={url} />;
        return (
          <Widget.List.Item
            key={String(l.port)}
            id={String(l.port)}
            title={`:${l.port}`}
            subtitle={projectLabel(l.cwd)}
            icon={{
              value: { source: Icon.Dot, tintColor: l.scope === "local" ? Color.Green : Color.Orange },
              tooltip: `${l.command} · pid ${l.pid} · ${scopeLabel(l)}\n${l.cwd || "unknown folder"}`,
            }}
            actions={
              <ActionPanel>
                {clickStops ? [stopAction, openAction] : [openAction, stopAction]}
                <Action.CopyToClipboard title="Copy URL" content={url} />
                {l.cwd && l.cwd !== "/" ? <Action.Open title="Open Folder" target={l.cwd} icon={Icon.Folder} /> : null}
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
