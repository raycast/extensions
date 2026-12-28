import { Icon, launchCommand, LaunchType, MenuBarExtra, open, openCommandPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { APP_URL, getCounts } from "./api";
import { plural } from "./format";

const launch = (name: string) => launchCommand({ name, type: LaunchType.UserInitiated });

export default function Command() {
  // This runs in the background every ten minutes: a failure is a line in the menu, never a toast.
  const { data, error, isLoading } = useCachedPromise(getCounts, [], { onError: () => {} });
  const messages = data?.unreadMessages ?? 0;
  const comments = data?.unreadComments ?? 0;
  const failed = data?.failedPosts ?? 0;
  const total = messages + failed;

  return (
    <MenuBarExtra
      icon={failed ? Icon.ExclamationMark : Icon.Bubble}
      title={total ? String(total) : undefined}
      tooltip="Social media studio: unread messages and failed posts"
      isLoading={isLoading}
    >
      {error ? <MenuBarExtra.Item title={`Could not refresh: ${error.message}`} icon={Icon.Warning} /> : null}
      <MenuBarExtra.Section>
        {data && data.unreadMessages !== null ? (
          <MenuBarExtra.Item
            title={plural(messages, "Unread Message")}
            icon={Icon.Message}
            onAction={() => launch("inbox")}
          />
        ) : null}
        {data && data.unreadComments !== null ? (
          <MenuBarExtra.Item
            title={plural(comments, "Unread Comment")}
            icon={Icon.SpeechBubble}
            onAction={() => open(`${APP_URL}/comments`)}
          />
        ) : null}
        {data ? (
          <MenuBarExtra.Item
            title={plural(failed, "Failed Post")}
            icon={Icon.ExclamationMark}
            onAction={() => launch("failed-posts")}
          />
        ) : null}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Create Post" icon={Icon.Pencil} onAction={() => launch("create-post")} />
        <MenuBarExtra.Item title="Scheduled Posts" icon={Icon.Calendar} onAction={() => launch("scheduled-posts")} />
        <MenuBarExtra.Item title="Open Social Media Studio" icon={Icon.Globe} onAction={() => open(APP_URL)} />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title="Configure Command" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
