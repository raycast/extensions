import {
  Color,
  environment,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getHealth, NotSetUpError, sync } from "./api";

const launch = (name: string) => () => launchCommand({ name, type: LaunchType.UserInitiated });

/**
 * Runs every minute in the background (see "interval" in package.json). Each background run pulls new
 * messages from Signal with one signal-cli call, then shows the unread count. There is no other background
 * process. Opening the menu only reads the store: Raycast unloads the command as soon as the menu closes,
 * which would cut a sync short, and the view the user picks from the menu syncs on its own.
 */
export default function Command() {
  const {
    data: health,
    isLoading,
    error,
  } = usePromise(async () => {
    try {
      if (environment.launchType === LaunchType.Background) await sync();
    } catch (err) {
      if (err instanceof NotSetUpError) throw err;
      // Other sync errors are recorded and shown via health.lastSyncError.
    }
    return getHealth();
  });

  const unread = health?.unread ?? 0;
  const problem = error
    ? error.name === "NotSetUpError"
      ? "Signal is not set up"
      : `Signal error: ${error.message}`
    : health?.lastSyncError
      ? `Sync failed: ${health.lastSyncError}`
      : undefined;

  // Raycast keeps the command alive only while isLoading is true, so hide only once the sync is done.
  const { hideMenuBarWhenRead } = getPreferenceValues<Preferences>();
  if (hideMenuBarWhenRead && !isLoading && !problem && unread === 0) return null;

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{ source: problem ? "menu-bar-icon-alert.svg" : "menu-bar-icon.svg", tintColor: Color.PrimaryText }}
      title={unread > 0 ? String(unread) : undefined}
      tooltip={problem ?? (unread > 0 ? `${unread} unread Signal messages` : "No unread Signal messages")}
    >
      {problem && (
        <MenuBarExtra.Section title={problem.length > 80 ? `${problem.slice(0, 79)}…` : problem}>
          {error?.name === "NotSetUpError" ? (
            <MenuBarExtra.Item title="Set up Signal…" icon={Icon.Mobile} onAction={launch("setup")} />
          ) : (
            <MenuBarExtra.Item title="Manage Account…" icon={Icon.Gear} onAction={launch("settings")} />
          )}
        </MenuBarExtra.Section>
      )}
      {!error && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={unread > 0 ? `Show ${unread} Unread Message${unread === 1 ? "" : "s"}` : "No Unread Messages"}
            icon={Icon.Envelope}
            shortcut={{ modifiers: ["cmd"], key: "u" }}
            onAction={launch("show-unread")}
          />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Conversations"
          icon={Icon.SpeechBubble}
          shortcut={{ modifiers: ["cmd"], key: "l" }}
          onAction={launch("conversations")}
        />
        <MenuBarExtra.Item
          title="Send Message…"
          icon={Icon.NewDocument}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={launch("send-message")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
