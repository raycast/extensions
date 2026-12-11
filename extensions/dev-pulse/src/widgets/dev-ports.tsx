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

type Prefs = { minPort?: string; showSystem?: boolean; clickAction?: "open" | "stop"; confirmStop?: boolean };

type Listener = { port: number; pid: number; command: string; cwd: string; localOnly: boolean };

const LSOF = "/usr/sbin/lsof";
const MAX_ITEMS = 12;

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

async function loadListeners(minPort: number, showSystem: boolean): Promise<Listener[]> {
  const listening = parseFields(await run(LSOF, ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpcn"]));

  const byPort = new Map<number, Listener>();
  for (const r of listening) {
    const match = /^(.*):(\d+)$/.exec(r.name);
    if (!match) continue;
    const port = Number(match[2]);
    if (port < minPort) continue;
    const localOnly = /^(127\.|\[::1\]|localhost)/.test(match[1]);
    const existing = byPort.get(port);
    if (existing) existing.localOnly &&= localOnly;
    else byPort.set(port, { port, pid: Number(r.pid), command: r.command, cwd: "", localOnly });
  }
  if (byPort.size === 0) return [];

  const pids = [...new Set([...byPort.values()].map((l) => l.pid))];
  const cwds = new Map<number, string>();
  for (const r of parseFields(await run(LSOF, ["-a", "-d", "cwd", "-p", pids.join(","), "-Fpn"]))) {
    cwds.set(Number(r.pid), r.name);
  }

  return [...byPort.values()]
    .map((l) => ({ ...l, cwd: cwds.get(l.pid) ?? "" }))
    .filter((l) => showSystem || (l.cwd !== "" && l.cwd !== "/"))
    .sort((a, b) => a.port - b.port);
}

function projectLabel(cwd: string): string {
  if (!cwd || cwd === "/") return "system";
  if (cwd === homedir()) return "~";
  return basename(cwd);
}

export default function DevPorts() {
  const prefs = getPreferenceValues<Prefs>();
  const minPort = Number(prefs.minPort) || 1024;
  const showSystem = prefs.showSystem ?? false;
  const confirmStop = prefs.confirmStop ?? true;
  const clickStops = prefs.clickAction === "stop";
  const { data, isLoading, error, revalidate } = useCachedPromise(loadListeners, [minPort, showSystem]);
  const listeners = (data ?? []).slice(0, MAX_ITEMS);

  function kill(l: Listener): boolean {
    try {
      process.kill(l.pid, "SIGTERM");
      return true;
    } catch (e) {
      // ESRCH means it already exited, which is what the user wanted.
      return (e as NodeJS.ErrnoException).code === "ESRCH";
    }
  }

  async function stop(targets: Listener[]) {
    if (targets.length === 0) return;
    const pids = [...new Set(targets.map((l) => l.pid))];
    const label = targets.map((l) => `:${l.port}`).join(", ");
    if (confirmStop) {
      const ok = await confirmAlert({
        title: targets.length === 1 ? `Stop ${targets[0].command} on :${targets[0].port}?` : `Stop ${label}?`,
        message: targets.map((l) => `:${l.port}  ${l.command} (pid ${l.pid})  ${l.cwd || "unknown folder"}`).join("\n"),
        primaryAction: { title: "Stop", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }
    const failed = pids.filter((pid) => !kill(targets.find((l) => l.pid === pid)!));
    if (failed.length === 0) {
      await showToast({ style: Toast.Style.Success, title: `Stopped ${label}` });
    } else {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't stop some processes",
        message: `pid ${failed.join(", ")} (owned by another user?)`,
      });
    }
    // Give servers a moment to release their ports before re-reading them.
    await new Promise((r) => setTimeout(r, 600));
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
        const url = `http://localhost:${l.port}`;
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
              value: { source: Icon.Dot, tintColor: l.localOnly ? Color.Green : Color.Orange },
              tooltip: `${l.command} · pid ${l.pid} · ${l.localOnly ? "this Mac only" : "all interfaces"}\n${l.cwd || "unknown folder"}`,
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
