import { Action, Alert, Clipboard, Color, confirmAlert, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { apiFetch } from "./api";
import { endpoints } from "./constants";
import { getDashboardUrl } from "./format";
import { MutateHeartbeats, MutateMonitors } from "./hooks";
import { HeartbeatItem, IncidentItem, MonitorItem } from "./interface";
import { getErrorMessage } from "./utils";

export function ActionCopyScreenshotUrl({ url }: { url: string }) {
  return (
    <Action
      title="Copy Screenshot URL"
      icon={Icon.Clipboard}
      onAction={async () => {
        await Clipboard.copy(url);

        showToast({ title: "Copied", message: "Screenshot URL copied to clipboard" });
      }}
    />
  );
}

export function ActionOpenInBetterStack({
  resource,
  item,
}: {
  resource: "monitors" | "heartbeats" | "incidents";
  item: MonitorItem | HeartbeatItem | IncidentItem;
}) {
  return (
    <Action.OpenInBrowser
      title="Open in Better Stack"
      icon="command-icon.png"
      url={getDashboardUrl(resource, item.id, item.attributes.team_id)}
      shortcut={Keyboard.Shortcut.Common.Open}
    />
  );
}

function confirmDelete(title: string, name: string) {
  return confirmAlert({
    title,
    message: `Are you sure you want to delete "${name}"? This can't be undone.`,
    icon: { source: Icon.Trash, tintColor: Color.Red },
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
}

// Shows progress in a toast while the request runs, then the result or the API's error message
async function withToast(titles: { loading: string; success: string; failure: string }, run: () => Promise<unknown>) {
  const toast = await showToast({ style: Toast.Style.Animated, title: titles.loading });

  try {
    await run();

    toast.style = Toast.Style.Success;
    toast.title = titles.success;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = titles.failure;
    toast.message = getErrorMessage(error);
  }
}

export function getMonitorName(item: MonitorItem) {
  return item.attributes.pronounceable_name || item.attributes.url || `Monitor ${item.id}`;
}

export function isPaused(item: MonitorItem | HeartbeatItem) {
  return item.attributes.paused ?? item.attributes.status === "paused";
}

export function ActionToggleMonitorPause({ item, mutate }: { item: MonitorItem; mutate: MutateMonitors }) {
  const paused = !isPaused(item);

  return (
    <Action
      title={paused ? "Pause Monitor" : "Resume Monitor"}
      icon={paused ? Icon.Pause : Icon.Play}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "p" },
        Windows: { modifiers: ["ctrl", "shift"], key: "p" },
      }}
      onAction={() =>
        withToast(
          paused
            ? { loading: "Pausing monitor...", success: "Monitor paused", failure: "Unable to pause monitor" }
            : { loading: "Resuming monitor...", success: "Monitor resumed", failure: "Unable to resume monitor" },
          () =>
            mutate(apiFetch(`${endpoints.monitors}/${item.id}`, { method: "PATCH", body: { paused } }), {
              optimisticUpdate: (monitors) =>
                (monitors ?? []).map((monitor) =>
                  monitor.id === item.id
                    ? {
                        ...monitor,
                        attributes: { ...monitor.attributes, paused, status: paused ? "paused" : "pending" },
                      }
                    : monitor,
                ),
            }),
        )
      }
    />
  );
}

export function ActionDeleteMonitor({ item, mutate }: { item: MonitorItem; mutate: MutateMonitors }) {
  return (
    <Action
      title="Delete Monitor"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.Remove}
      onAction={async () => {
        if (!(await confirmDelete("Delete Monitor?", getMonitorName(item)))) {
          return;
        }

        await withToast(
          { loading: "Deleting monitor...", success: "Monitor deleted", failure: "Unable to delete monitor" },
          () =>
            mutate(apiFetch(`${endpoints.monitors}/${item.id}`, { method: "DELETE" }), {
              optimisticUpdate: (monitors) => (monitors ?? []).filter((monitor) => monitor.id !== item.id),
            }),
        );
      }}
    />
  );
}

export function ActionToggleHeartbeatPause({ item, mutate }: { item: HeartbeatItem; mutate: MutateHeartbeats }) {
  const paused = !isPaused(item);

  return (
    <Action
      title={paused ? "Pause Heartbeat" : "Resume Heartbeat"}
      icon={paused ? Icon.Pause : Icon.Play}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "p" },
        Windows: { modifiers: ["ctrl", "shift"], key: "p" },
      }}
      onAction={() =>
        withToast(
          paused
            ? { loading: "Pausing heartbeat...", success: "Heartbeat paused", failure: "Unable to pause heartbeat" }
            : { loading: "Resuming heartbeat...", success: "Heartbeat resumed", failure: "Unable to resume heartbeat" },
          () =>
            mutate(apiFetch(`${endpoints.heartbeats}/${item.id}`, { method: "PATCH", body: { paused } }), {
              optimisticUpdate: (heartbeats) =>
                (heartbeats ?? []).map((heartbeat) =>
                  heartbeat.id === item.id
                    ? {
                        ...heartbeat,
                        attributes: { ...heartbeat.attributes, paused, status: paused ? "paused" : "pending" },
                      }
                    : heartbeat,
                ),
            }),
        )
      }
    />
  );
}

export function ActionDeleteHeartbeat({ item, mutate }: { item: HeartbeatItem; mutate: MutateHeartbeats }) {
  return (
    <Action
      title="Delete Heartbeat"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.Remove}
      onAction={async () => {
        if (!(await confirmDelete("Delete Heartbeat?", item.attributes.name))) {
          return;
        }

        await withToast(
          { loading: "Deleting heartbeat...", success: "Heartbeat deleted", failure: "Unable to delete heartbeat" },
          () =>
            mutate(apiFetch(`${endpoints.heartbeats}/${item.id}`, { method: "DELETE" }), {
              optimisticUpdate: (heartbeats) => (heartbeats ?? []).filter((heartbeat) => heartbeat.id !== item.id),
            }),
        );
      }}
    />
  );
}

export function ActionDeleteIncident({ item, onDeleted }: { item: IncidentItem; onDeleted: () => void }) {
  return (
    <Action
      title="Delete Incident"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.Remove}
      onAction={async () => {
        if (
          !(await confirmDelete(
            "Delete Incident?",
            item.attributes.name || item.attributes.cause || `Incident ${item.id}`,
          ))
        ) {
          return;
        }

        await withToast(
          { loading: "Deleting incident...", success: "Incident deleted", failure: "Unable to delete incident" },
          async () => {
            await apiFetch(`${endpoints.incidents}/${item.id}`, {
              method: "DELETE",
              teamId: item.attributes.team_id || undefined,
            });
            onDeleted();
          },
        );
      }}
    />
  );
}
