import { Clipboard, Color, Icon, Keyboard, MenuBarExtra, open, openExtensionPreferences } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { APP_LINKS, isAuthError, listConnections, listFailedPosts, listScheduledPosts, withWorkspace } from "./lib/api";
import { COMMAND, openCommand } from "./lib/commands";
import { describeError, NO_WORKSPACES } from "./lib/errors";
import { formatMenuBarTime, formatWhen, postText, truncate } from "./lib/format";
import { platformIcon, platformName } from "./lib/platforms";
import { useWorkspace } from "./lib/workspace";

const UPCOMING_COUNT = 5;

async function loadMenuBar() {
  const [scheduled, failed, connections] = await Promise.all([
    listScheduledPosts(UPCOMING_COUNT),
    listFailedPosts(100),
    listConnections(),
  ]);
  return {
    upcoming: scheduled.data,
    failedCount: failed.data.length,
    failedMore: !!failed.pagination?.next_cursor,
    names: Object.fromEntries(connections.map((c) => [c.id, c.display_name ?? ""])) as Record<string, string>,
  };
}

export default function MenuBar() {
  const ws = useWorkspace();
  const {
    data,
    isLoading: dataLoading,
    error: dataError,
  } = useCachedPromise((id?: string) => withWorkspace(id, loadMenuBar), [ws.workspaceId], {
    execute: ws.ready,
    keepPreviousData: true,
  });
  const isLoading = ws.isLoading || dataLoading;
  const error = ws.error ?? dataError;
  const noWorkspaces = ws.isOrgKey && !ws.isLoading && !ws.error && ws.workspaces.length === 0;

  const next = data?.upcoming[0];
  const failedCount = data?.failedCount ?? 0;
  // failedMore without a count: more failed rows exist that weren't checked yet,
  // so keep a way into the Failed view instead of hiding it.
  const showFailed = failedCount > 0 || !!data?.failedMore;
  const failedTitle =
    failedCount > 0
      ? `${failedCount}${data?.failedMore ? "+" : ""} Failed ${failedCount === 1 ? "Post" : "Posts"}`
      : "Check Failed Posts";

  const title = next?.scheduled_for ? formatMenuBarTime(next.scheduled_for) : undefined;
  const icon =
    failedCount > 0
      ? { source: Icon.ExclamationMark, tintColor: Color.Red }
      : { source: "menu-bar-icon.png", tintColor: Color.PrimaryText };
  const tooltip = next?.scheduled_for
    ? `Next ShortSync post: ${formatWhen(next.scheduled_for)}`
    : error
      ? describeError(error).title
      : "ShortSync";

  return (
    <MenuBarExtra icon={icon} title={title} tooltip={tooltip} isLoading={isLoading}>
      {noWorkspaces ? (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title={NO_WORKSPACES.title} icon={Icon.Warning} />
        </MenuBarExtra.Section>
      ) : null}
      {error && !data ? (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title={describeError(error).title} icon={Icon.Warning} />
          {isAuthError(error) ? (
            <>
              <MenuBarExtra.Item title="Add Your API Key" icon={Icon.Key} onAction={openExtensionPreferences} />
              <MenuBarExtra.Item
                title="Get an API Key"
                icon={Icon.Globe}
                onAction={() => open(APP_LINKS.apiSettings())}
              />
            </>
          ) : null}
        </MenuBarExtra.Section>
      ) : null}

      {data ? (
        <MenuBarExtra.Section
          title={`${data.upcoming.length > 0 ? "Next Scheduled Posts" : "Nothing Scheduled"}${ws.workspace ? ` in ${ws.workspace.name}` : ""}`}
        >
          {data.upcoming.map((post) => {
            const text = postText(post);
            const account = data.names[post.connection_id];
            return (
              <MenuBarExtra.Item
                key={post.id}
                icon={platformIcon(post.platform)}
                title={text ? truncate(text, 40) : "No caption"}
                subtitle={formatWhen(post.scheduled_for)}
                tooltip={account ? `${platformName(post.platform)}: ${account}` : platformName(post.platform)}
                onAction={() => open(APP_LINKS.scheduled())}
                alternate={
                  text ? (
                    <MenuBarExtra.Item
                      icon={Icon.CopyClipboard}
                      title={`Copy Caption: ${truncate(text, 30)}`}
                      onAction={() => Clipboard.copy(text)}
                    />
                  ) : undefined
                }
              />
            );
          })}
        </MenuBarExtra.Section>
      ) : null}

      {data && showFailed ? (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
            title={failedTitle}
            onAction={() => openCommand(COMMAND.ScheduledPosts)}
          />
        </MenuBarExtra.Section>
      ) : null}

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Create Post"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => openCommand(COMMAND.CreatePost)}
        />
        <MenuBarExtra.Item
          title="Scheduled Posts"
          icon={Icon.Calendar}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "l" }, Windows: { modifiers: ["ctrl"], key: "l" } }}
          onAction={() => openCommand(COMMAND.ScheduledPosts)}
        />
        <MenuBarExtra.Item
          title="Open ShortSync"
          icon={Icon.Globe}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => open(APP_LINKS.dashboard())}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {ws.isOrgKey && ws.workspaces.length > 1 ? (
          <MenuBarExtra.Submenu title="Workspace" icon={Icon.TwoPeople}>
            {ws.workspaces.map((w) => (
              <MenuBarExtra.Item
                key={w.id}
                title={w.name}
                icon={w.id === ws.workspaceId ? Icon.CheckCircle : Icon.Circle}
                onAction={() => ws.setWorkspaceId(w.id)}
              />
            ))}
          </MenuBarExtra.Submenu>
        ) : null}
        <MenuBarExtra.Item title="Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
