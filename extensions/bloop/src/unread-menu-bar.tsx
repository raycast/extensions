import {
  environment,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openCommandPreferences,
  showHUD,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import * as bloop from "./lib/bloop";
import { parseAddress, shortWhen } from "./lib/format";
import type { Email } from "./lib/types";

/** How many unread emails the menu lists; the count covers up to 50. */
const shown = 10;

/** Why a background refresh left the count as it was. */
class Skipped extends Error {}

/** The unread count in the menu bar, and your newest unread mail one click away. */
export default function UnreadMenuBar() {
  const { showCount } = getPreferenceValues<Preferences.UnreadMenuBar>();
  const { data, isLoading, revalidate, mutate } = useCachedPromise(
    async () => {
      // A refresh on Raycast's timer only asks a Bloop that's already open: asking would open it.
      if (environment.launchType === LaunchType.Background && !(await bloop.isBloopRunning())) throw new Skipped();
      return bloop.listEmails({ unread: true, limit: 50 });
    },
    [],
    { keepPreviousData: true, onError: () => undefined },
  );

  const unread = data ?? [];
  const count = unread.length >= 50 ? "50+" : String(unread.length);

  async function markRead(emails: Email[]) {
    const ids = emails.map((email) => email.id);
    try {
      await mutate(bloop.mark("read", ids), {
        optimisticUpdate: (list) => (list ?? []).filter((email) => !ids.includes(email.id)),
      });
    } catch (error) {
      await showHUD(`Couldn't mark as read: ${error instanceof Error ? error.message : error}`);
    }
  }

  return (
    <MenuBarExtra
      icon={Icon.Envelope}
      title={showCount && unread.length > 0 ? count : undefined}
      tooltip={unread.length ? `${count} unread in Bloop` : "Nothing unread in Bloop"}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section title={unread.length ? `Unread · ${count}` : "Nothing unread"}>
        {unread.slice(0, shown).map((email) => (
          <MenuBarExtra.Item
            key={email.id}
            icon={Icon.Envelope}
            title={clip(parseAddress(email.from).name, 24)}
            subtitle={clip(email.subject || "(No Subject)", 40)}
            tooltip={`${email.subject}\n${email.preview}`}
            onAction={() => bloop.openInBloop(email.id).catch(() => bloop.openBloop())}
            alternate={
              <MenuBarExtra.Item
                icon={Icon.CheckCircle}
                title={`Mark as Read: ${clip(parseAddress(email.from).name, 24)}`}
                subtitle={shortWhen(email.date)}
                onAction={() => markRead([email])}
              />
            }
          />
        ))}
        {unread.length > shown && (
          <MenuBarExtra.Item title={`${unread.length - shown} more…`} onAction={() => launch("inbox")} />
        )}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Inbox in Raycast"
          icon={Icon.Tray}
          shortcut={{ modifiers: ["cmd"], key: "i" }}
          onAction={() => launch("inbox")}
        />
        <MenuBarExtra.Item
          title="Compose Email"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => launch("compose-email")}
        />
        {unread.length > 0 && (
          <MenuBarExtra.Item
            title={unread.length >= 50 ? "Mark These 50 as Read" : `Mark All ${unread.length} as Read`}
            icon={Icon.CheckList}
            onAction={() => markRead(unread)}
          />
        )}
        <MenuBarExtra.Item
          title="Check for New Mail"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={async () => {
            try {
              await bloop.sync();
              revalidate();
            } catch (error) {
              await showHUD(`Couldn't check for new mail: ${error instanceof Error ? error.message : error}`);
            }
          }}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Open Bloop.email" icon={Icon.AppWindow} onAction={() => bloop.openBloop()} />
        <MenuBarExtra.Item title="Settings…" icon={Icon.Gear} onAction={openCommandPreferences} />
        <MenuBarExtra.Item
          title="Bloop.email Website"
          icon={Icon.Globe}
          onAction={() => open("https://bloop.email/")}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

/** Opens one of the extension's commands, saying so when it can't, as when it's turned off. */
async function launch(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showHUD(`Couldn't open it: ${error instanceof Error ? error.message : error}`);
  }
}

/** Short enough for a menu, with an ellipsis when cut. */
function clip(text: string, length: number) {
  return text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;
}
