import { Action, ActionPanel, Icon, Keyboard, openExtensionPreferences, Widget } from "@raycast/api";
import { summarize, type Summary } from "../mise/updates";
import { REMOVED_CONFIG_TITLE, RemovedConfigActions } from "../ui/LoadError";
import { openOutdatedTools } from "../ui/openOutdatedTools";
import { useUpdates } from "../ui/useUpdates";

export default function ToolUpdates() {
  const { loaded, isLoading, refresh } = useUpdates();
  const updates = loaded?.status === "found" ? loaded.updates : undefined;
  const { stats, problem }: Summary = updates ? summarize(updates, Date.now()) : { stats: [] };
  const removedConfig = updates?.outdated.failure?.removedConfig ?? updates?.vulnerable?.failure?.removedConfig;

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {loaded?.status === "missing" ? (
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          ) : (
            <Action title="Open Outdated Tools" icon={Icon.List} onAction={() => openOutdatedTools()} />
          )}
          {removedConfig && <RemovedConfigActions error={removedConfig} />}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={refresh}
          />
          {updates?.outdated.last && updates.outdated.last.value.outdated > 0 && (
            <Action title="Upgrade All" icon={Icon.ArrowUp} onAction={() => openOutdatedTools("all")} />
          )}
        </ActionPanel>
      }
    >
      {loaded?.status === "missing" ? (
        <Widget.EmptyState title="mise not found" subtitle="Set Mise Path in the extension preferences" />
      ) : problem ? (
        <Widget.EmptyState
          title={removedConfig ? REMOVED_CONFIG_TITLE : problem.title}
          subtitle={problem.failure?.message}
        />
      ) : (
        <Widget.EmptyState title="All tools up to date" />
      )}
      {stats.map((stat) => (
        <Widget.Stats.Item key={stat.id} {...stat} />
      ))}
    </Widget.Stats>
  );
}
