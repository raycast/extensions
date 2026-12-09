import {
  Action,
  ActionPanel,
  Application,
  Color,
  getApplications,
  Icon,
  Image,
  Keyboard,
  List,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  deleteRule,
  getState,
  HelperNotRunningError,
  Permission,
  putRule,
  putSystemVolume,
  Rule,
  RuleStatus,
  startHelper,
  subscribeToState,
} from "./api";
import {
  findRule,
  formatVolume,
  Output,
  stepVolume,
  VOLUME_PRESETS,
  volumeBar,
  volumeChange,
  withoutRule,
  withChanges,
  withRule,
  withSystemVolume,
} from "./state-updates";

/**
 * What the shared volume actions act on: an app row or the System Volume row. `volume`/`muted` undefined: that
 * control doesn't exist (a device without volume or mute), so its actions are left out.
 */
interface Level {
  volume?: number;
  muted?: boolean;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
}

/** Whatever a row stands for: an app, and its rule if it has one. */
interface Target {
  bundleId: string;
  name: string;
  rule?: Rule;
}

/**
 * Route App Audio: one list with four sections.
 *
 *   System         the default output's own volume (the macOS slider): a text bar, presets, Louder/Quieter, Mute
 *   Saved Rules    every rule, with its volume, device and status
 *   Playing Now    apps making sound that have no rule yet
 *   Applications   every installed app, only while searching (otherwise it would be hundreds of rows)
 *
 * Every row has: Route to ▸ System Default (Follows Changes) / <device>, Volume ▸ <preset>, Louder (⌘⇧↑),
 * Quieter (⌘⇧↓), Mute/Unmute (⌘⇧M), Copy Bundle ID, Refresh; rows with a rule also Remove Rule (⌃X). Changing the
 * volume or mute of an app without a rule gives it a rule that follows the system default: a volume needs a tap, the
 * default keeps the app where it was playing. Changing the volume of a muted app unmutes it, like the volume keys.
 *
 * Two states replace or extend the list:
 *   - helper not running → an empty view with "Start AudioRouter" (the cached list is hidden: it would show routes
 *     as if they were live)
 *   - permission not granted → a warning row on top, with "Open Privacy Settings"; the list stays usable
 *
 * The helper is the source of truth: this command keeps no state of its own. `useCachedPromise` shows the last known
 * state the moment the command opens (Raycast caches it between runs), then refreshes in the background. Changes go
 * through `mutate`: the list updates optimistically at once, the request runs, then the state is fetched again.
 *
 * While the list is open it also listens to the helper's event stream (`GET /v1/events`): every state the helper
 * sends replaces the data, so changes made elsewhere (volume keys, a device plugged in, Music starting to play) show
 * up by themselves. Closing the list closes the stream.
 */
export default function Command() {
  const [searchText, setSearchText] = useState("");
  const [starting, setStarting] = useState(false);
  const {
    data: state,
    error,
    isLoading: stateLoading,
    mutate,
    revalidate,
  } = useCachedPromise(getState, [], {
    keepPreviousData: true,
    // The default failure toast would say "AudioRouter isn't running" on top of the empty view saying the same.
    onError: (error) => {
      if (!(error instanceof HelperNotRunningError)) showFailureToast(error, { title: "Couldn't load AudioRouter" });
    },
  });
  const { data: installed, isLoading: appsLoading } = useCachedPromise(installedApplications);

  // Live updates. The effect runs once (subscribe on open, close on unmount), so it reads the latest mutate/error
  // through a ref instead of capturing the first render's.
  const latest = useRef({ mutate, revalidate, error });
  latest.current = { mutate, revalidate, error };
  useEffect(() => {
    const subscription = subscribeToState((next) => {
      const { mutate, revalidate, error } = latest.current;
      if (error) {
        // An error view is showing (e.g. "AudioRouter isn't running") and the helper is back. mutate only replaces
        // data, so fetch properly once: that clears the error.
        revalidate();
        return;
      }
      // Replace the data with the helper's state. Not followed by a fetch (we have the state), no rollback.
      mutate(Promise.resolve(next), {
        optimisticUpdate: () => next,
        shouldRevalidateAfter: false,
        rollbackOnError: false,
      }).catch(() => {});
    });
    return () => subscription.close();
  }, []);

  // Icons come from the installed apps, looked up by bundle ID (case-insensitive, like macOS).
  const appsByBundleId = useMemo(
    () => new Map((installed ?? []).map((app) => [app.bundleId!.toLowerCase(), app])),
    [installed],
  );
  const iconFor = (bundleId: string): Image.ImageLike => {
    const app = appsByBundleId.get(bundleId.toLowerCase());
    return app ? { fileIcon: app.path } : Icon.AppWindow;
  };

  const system = state?.systemVolume;
  const devices = state?.devices ?? [];
  const rules = state?.rules ?? [];
  const ruled = new Set(rules.map((rule) => rule.bundleId.toLowerCase()));
  const playing = (state?.apps ?? []).filter((app) => app.isPlaying && !ruled.has(app.bundleId.toLowerCase()));
  const shown = new Set([...ruled, ...playing.map((app) => app.bundleId.toLowerCase())]);
  const others = searchText ? (installed ?? []).filter((app) => !shown.has(app.bundleId!.toLowerCase())) : [];

  async function route(target: Target, output: Output) {
    const where = output === "system-default" ? "the system default" : output.name;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Routing ${target.name} to ${where}…` });
    const body =
      output === "system-default"
        ? { followsSystemDefault: true, appName: target.name }
        : { deviceUID: output.uid, appName: target.name };
    try {
      const rule: Rule = await mutate(putRule(target.bundleId, body), {
        optimisticUpdate: (current) => current && withRule(current, target.bundleId, target.name, output),
      });
      toast.style = Toast.Style.Success;
      toast.title = `${target.name} → ${where}`;
      toast.message = statusTag(rule.status).label;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't route ${target.name}`;
      toast.message = messageOf(error);
    }
  }

  /**
   * Sends volume/mute changes for a target. With a rule: only those fields; the helper keeps the device (even an
   * unplugged one) and fades the running route. Without one: a rule that follows the system default, so the app stays
   * where it was playing, now on a tap.
   */
  async function changeLevel(target: Target, changes: { volume?: number; muted?: boolean }, success: string) {
    const body = target.rule ? changes : { followsSystemDefault: true, appName: target.name, ...changes };
    try {
      await mutate(putRule(target.bundleId, body), {
        optimisticUpdate: (current) =>
          current &&
          withChanges(
            target.rule ? current : withRule(current, target.bundleId, target.name, "system-default"),
            target.bundleId,
            changes,
          ),
      });
      await showToast({ style: Toast.Style.Success, title: success });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Couldn't change the volume of ${target.name}`,
        message: messageOf(error),
      });
    }
  }

  async function changeVolume(target: Target, volume: number) {
    // An app without a rule plays at 100%, unmuted.
    const change = volumeChange(
      target.name,
      { volume: target.rule?.volume ?? 1, muted: target.rule?.muted ?? false },
      volume,
    );
    if ("already" in change) {
      // At the end of the range (or picking the current preset): say so, rather than doing nothing visible.
      await showToast({ style: Toast.Style.Success, title: change.already });
      return;
    }
    await changeLevel(target, change.changes, change.message);
  }

  async function toggleMute(target: Target) {
    const muted = !(target.rule?.muted ?? false);
    await changeLevel(target, { muted }, `${target.name} ${muted ? "muted" : "unmuted"}`);
  }

  // MARK: System volume

  async function changeSystem(changes: { volume?: number; muted?: boolean }, success: string) {
    try {
      await mutate(putSystemVolume(changes), {
        optimisticUpdate: (current) => current && withSystemVolume(current, changes),
      });
      await showToast({ style: Toast.Style.Success, title: success });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't change the system volume",
        message: messageOf(error),
      });
    }
  }

  async function changeSystemVolume(volume: number) {
    const system = state?.systemVolume;
    if (system?.volume === undefined) return;
    const change = volumeChange("System volume", { volume: system.volume, muted: system.muted ?? false }, volume);
    if ("already" in change) {
      await showToast({ style: Toast.Style.Success, title: change.already });
      return;
    }
    await changeSystem(change.changes, change.message);
  }

  async function toggleSystemMute() {
    const muted = !(state?.systemVolume?.muted ?? false);
    await changeSystem({ muted }, `System volume ${muted ? "muted" : "unmuted"}`);
  }

  async function start() {
    setStarting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Starting AudioRouter…" });
    try {
      // mutate waits for the start (which itself waits until the socket answers), then fetches the state again.
      await mutate(startHelper());
      toast.style = Toast.Style.Success;
      toast.title = "AudioRouter started";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't start AudioRouter";
      toast.message = messageOf(error);
    } finally {
      setStarting(false);
    }
  }

  async function removeRule(target: Target) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Removing rule for ${target.name}…` });
    try {
      await mutate(deleteRule(target.bundleId), {
        optimisticUpdate: (current) => current && withoutRule(current, target.bundleId),
      });
      toast.style = Toast.Style.Success;
      toast.title = `${target.name} plays normally again`;
      toast.message = "System default output, full volume";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `Couldn't remove the rule for ${target.name}`;
      toast.message = messageOf(error);
    }
  }

  // A fragment, not a section: on app rows these sit between Route to and Remove Rule. Louder/Quieter are always
  // there, also at 100%/0%, so a key press always gives feedback ("already at 100%").
  const volumeActions = ({ volume, muted, setVolume, toggleMute }: Level) => (
    <>
      {volume !== undefined && (
        <>
          <ActionPanel.Submenu title="Volume" icon={volumeIcon(volume)}>
            {VOLUME_PRESETS.map((preset) => (
              <Action
                key={preset}
                title={formatVolume(preset)}
                icon={Math.abs(preset - volume) < 0.005 ? Icon.CheckCircle : Icon.Circle}
                onAction={() => setVolume(preset)}
              />
            ))}
          </ActionPanel.Submenu>
          <Action
            title="Louder"
            icon={Icon.SpeakerUp}
            // ⌘⇧↑. Not ⌘↑/⌘↓: Raycast keeps those for jumping to the top/bottom of the list, they never reach an action.
            shortcut={Keyboard.Shortcut.Common.MoveUp}
            onAction={() => setVolume(stepVolume(volume, "up"))}
          />
          <Action
            title="Quieter"
            icon={Icon.SpeakerDown}
            shortcut={Keyboard.Shortcut.Common.MoveDown} // ⌘⇧↓
            onAction={() => setVolume(stepVolume(volume, "down"))}
          />
        </>
      )}
      {muted !== undefined && (
        <Action
          title={muted ? "Unmute" : "Mute"}
          icon={muted ? Icon.SpeakerOn : Icon.SpeakerOff}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          onAction={toggleMute}
        />
      )}
    </>
  );

  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  const actions = (target: Target) => (
    <ActionPanel>
      <ActionPanel.Section>
        <ActionPanel.Submenu title="Route to" icon={Icon.Speaker}>
          <Action
            title="System Default (Follows Changes)"
            icon={target.rule?.followsSystemDefault ? Icon.CheckCircle : Icon.Circle}
            onAction={() => route(target, "system-default")}
          />
          {devices.map((device) => (
            <Action
              key={device.uid}
              // "Current": routing here pins the device, it won't follow a later change of the default.
              title={device.isDefault ? `${device.name} (Current Default)` : device.name}
              icon={device.uid === target.rule?.deviceUID ? Icon.CheckCircle : Icon.Circle}
              onAction={() => route(target, device)}
            />
          ))}
        </ActionPanel.Submenu>
        {volumeActions({
          volume: target.rule?.volume ?? 1,
          muted: target.rule?.muted ?? false,
          setVolume: (volume) => changeVolume(target, volume),
          toggleMute: () => toggleMute(target),
        })}
        {target.rule && (
          <Action
            title="Remove Rule"
            icon={Icon.XMarkCircle}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => removeRule(target)}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Bundle ID"
          content={target.bundleId}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );

  if (error instanceof HelperNotRunningError) {
    return (
      <List isLoading={starting}>
        <List.EmptyView
          icon={Icon.SpeakerOff}
          title="AudioRouter isn't running"
          description="The helper app does the routing; this command only controls it. Press ↵ to start it."
          actions={
            <ActionPanel>
              <Action title="Start AudioRouter" icon={Icon.Play} onAction={start} />
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (error && !state) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't reach AudioRouter"
          description={messageOf(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={stateLoading || appsLoading}
      searchBarPlaceholder="Search apps…"
      onSearchTextChange={setSearchText}
      // Setting onSearchTextChange turns Raycast's own filtering off unless asked for; we only want to know
      // *whether* there's a search, Raycast still does the matching.
      filtering={{ keepSectionOrder: true }}
    >
      {system && (
        <List.Section title="System">
          <List.Item
            icon={system.muted ? Icon.SpeakerOff : volumeIcon(system.volume ?? 1)}
            title="System Volume"
            subtitle={system.deviceName}
            keywords={["volume", "system", "output", "sound", "mute"]}
            accessories={
              system.volume === undefined
                ? [{ text: "No volume control", tooltip: "This device's level is set on the device itself" }]
                : [
                    {
                      text: volumeBar(system.volume),
                      tooltip: "The default output's own volume, as in Control Center",
                    },
                    system.muted
                      ? { icon: Icon.SpeakerOff, text: "Muted", tooltip: `Unmutes at ${formatVolume(system.volume)}` }
                      : { text: formatVolume(system.volume) },
                  ]
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  {volumeActions({
                    volume: system.volume,
                    muted: system.muted,
                    setVolume: changeSystemVolume,
                    toggleMute: toggleSystemMute,
                  })}
                </ActionPanel.Section>
                <ActionPanel.Section>{refreshAction}</ActionPanel.Section>
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      {state && state.permission !== "granted" && (
        <List.Section title="Permission">
          <List.Item
            icon={{ source: Icon.Warning, tintColor: Color.Red }}
            title="AudioRouter can't route audio"
            subtitle={permissionHint(state.permission)}
            keywords={["permission", "privacy"]}
            actions={
              <ActionPanel>
                <Action title="Open Privacy Settings" icon={Icon.Gear} onAction={() => open(PRIVACY_SETTINGS_URL)} />
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      <List.Section title="Saved Rules">
        {rules.map((rule) => {
          const status = statusTag(rule.status);
          const target = { bundleId: rule.bundleId, name: rule.appName ?? rule.bundleId, rule };
          return (
            <List.Item
              key={rule.bundleId}
              icon={iconFor(rule.bundleId)}
              title={target.name}
              keywords={[rule.bundleId]}
              accessories={[
                rule.muted
                  ? { icon: Icon.SpeakerOff, text: "Muted", tooltip: `Unmutes at ${formatVolume(rule.volume)}` }
                  : { icon: volumeIcon(rule.volume), text: formatVolume(rule.volume), tooltip: "Volume" },
                rule.followsSystemDefault
                  ? {
                      icon: Icon.Speaker,
                      text: `Default · ${rule.deviceName ?? "none"}`,
                      tooltip: "Follows the system default output",
                    }
                  : { icon: Icon.Speaker, text: rule.deviceName ?? "Disconnected device" },
                { tag: { value: status.label, color: status.color }, tooltip: rule.error ?? status.tooltip },
              ]}
              actions={actions(target)}
            />
          );
        })}
      </List.Section>

      <List.Section title="Playing Now">
        {playing.map((app) => (
          <List.Item
            key={app.bundleId}
            icon={iconFor(app.bundleId)}
            title={app.name}
            keywords={[app.bundleId]}
            accessories={[{ icon: Icon.Play, tooltip: "Playing on the system default output" }]}
            actions={actions({ bundleId: app.bundleId, name: app.name })}
          />
        ))}
      </List.Section>

      <List.Section title="Applications">
        {others.map((app) => {
          const target = { bundleId: app.bundleId!, name: app.localizedName ?? app.name };
          return (
            <List.Item
              key={app.bundleId}
              icon={{ fileIcon: app.path }}
              title={target.name}
              keywords={[app.bundleId!]}
              actions={actions({ ...target, rule: state && findRule(state, target.bundleId) })}
            />
          );
        })}
      </List.Section>
    </List>
  );
}

/** How each rule status looks: docs/api.md ▸ Rule status. */
function statusTag(status: RuleStatus): { label: string; color: Color; tooltip: string } {
  switch (status) {
    case "active":
      return { label: "Active", color: Color.Green, tooltip: "Playing on this device" };
    case "waiting-for-app":
      return { label: "Waiting for App", color: Color.SecondaryText, tooltip: "Routes as soon as the app starts" };
    case "device-missing":
      return { label: "Device Missing", color: Color.Orange, tooltip: "On the default output until it reconnects" };
    case "no-permission":
      return { label: "No Permission", color: Color.Red, tooltip: "System Audio Recording isn't granted" };
    case "error":
      return { label: "Error", color: Color.Red, tooltip: "Couldn't route; retried on the next change" };
    case "pending":
      return { label: "Pending", color: Color.SecondaryText, tooltip: "Being applied…" };
  }
}

function volumeIcon(volume: number): Image.ImageLike {
  if (volume <= 0) return Icon.SpeakerOff;
  return volume < 0.5 ? Icon.SpeakerLow : Icon.SpeakerHigh;
}

/** System Settings ▸ Privacy & Security ▸ Screen & System Audio Recording (docs/api.md ▸ Permission). */
const PRIVACY_SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture";

function permissionHint(permission: Permission): string {
  switch (permission) {
    case "denied":
    case "unknown":
      return "Allow it under System Audio Recording, then reopen";
    case "notDetermined":
      return "Answer the prompt from AudioRouter, or allow it in Privacy Settings";
    case "granted":
      return "";
  }
}

/** The text for a failure toast. ApiError and HelperNotRunningError messages are written to be shown as-is. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Installed apps that have a bundle ID (the only kind a rule can name), sorted by name. */
async function installedApplications(): Promise<Application[]> {
  const apps = await getApplications();
  return apps
    .filter((app) => app.bundleId)
    .sort((a, b) => (a.localizedName ?? a.name).localeCompare(b.localizedName ?? b.name));
}
