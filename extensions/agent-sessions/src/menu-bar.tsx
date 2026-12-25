import { displayStatus } from "./groups";
import { Icon, launchCommand, LaunchType, MenuBarExtra } from "@raycast/api";
import { harnesses, providers } from "./harnesses";
import { sessionSourceLabel } from "./session-navigation";
import { age, sessionPreview, statuses, statusIcon } from "./status";
import { useSessions } from "./use-sessions";

export default function AgentMenuBar() {
  const {
    sessions,
    cloudWarnings,
    error,
    isLoading,
    refresh,
    clearReadSessions,
    isUnread,
    openSession,
  } = useSessions();
  const attention = sessions.filter(
    (item) => item.status === "attention" || item.status === "error",
  ).length;
  const working = sessions.filter(
    (item) => displayStatus(item) === "working",
  ).length;
  const title = error
    ? "!"
    : attention
      ? `${attention} need you · ${working} working`
      : `${working} working`;
  return (
    <MenuBarExtra
      title={title}
      icon={statusIcon(
        error
          ? "error"
          : attention
            ? "attention"
            : working
              ? "working"
              : "idle",
      )}
      isLoading={isLoading}
      tooltip={providers
        .map((provider) => harnesses[provider].label)
        .join(" · ")}
    >
      {error && (
        <MenuBarExtra.Item title="Could not refresh — open Agent Sessions" />
      )}
      {cloudWarnings.map(({ provider, message }) => (
        <MenuBarExtra.Item key={provider} title={message} />
      ))}
      {sessions.slice(0, 20).map((item) => (
        <MenuBarExtra.Item
          key={item.id}
          title={`${item.title} · ${sessionSourceLabel(item)} · ${item.sessionId.slice(0, 6)}`}
          subtitle={`${isUnread(item) ? "● " : ""}${item.status === "attention" ? sessionPreview(item) : statuses[displayStatus(item)].title} · ${age(item.updatedAt)}`}
          icon={statusIcon(displayStatus(item))}
          onAction={() => openSession(item)}
        />
      ))}
      {!sessions.length && !isLoading && (
        <MenuBarExtra.Item title="No recent agent sessions" />
      )}
      <MenuBarExtra.Separator />
      <MenuBarExtra.Item
        title="Show All Agent Sessions"
        icon={Icon.List}
        onAction={() =>
          launchCommand({ name: "sessions", type: LaunchType.UserInitiated })
        }
      />
      <MenuBarExtra.Item
        title="Clear All Read Sessions"
        icon={Icon.Eraser}
        onAction={clearReadSessions}
      />
      <MenuBarExtra.Item
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={refresh}
      />
    </MenuBarExtra>
  );
}
