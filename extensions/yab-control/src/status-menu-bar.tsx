import { Color, Icon, Image, MenuBarExtra, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getStatus, isActive, isExternalSession, isRunning, listSessions, YabSession, YabStatus } from "./lib/agent";
import { bringYabForward, formatDuration, openCommand, sessionAppearance, sessionTitle } from "./lib/ui";
import { errorMessage } from "./lib/yab";

interface Overview {
  status: YabStatus;
  sessions: YabSession[];
}

async function loadOverview(): Promise<Overview> {
  const status = await getStatus();
  // Asking a closed Yab for its sessions could wake it, so they are read only while it is running.
  const sessions = status.running ? await listSessions().catch(() => []) : [];
  return { status, sessions };
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function shorten(text: string, length = 56): string {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

export default function Command() {
  const { data, isLoading, error } = useCachedPromise(loadOverview, [], {
    keepPreviousData: true,
    // A background refresh has nowhere to show a toast; the menu itself reports the problem.
    onError: () => undefined,
  });

  const status = data?.status;
  const sessions = data?.sessions ?? [];
  const needsYou = sessions.filter((session) => session.waiting);
  const running = sessions.filter((session) => isRunning(session) && !session.waiting && !isExternalSession(session));
  const recent = sessions.filter((session) => !isActive(session) && !isExternalSession(session)).slice(0, 5);

  const waitingCount = Math.max(status?.waiting ?? 0, needsYou.length);
  const workingCount = Math.max(status?.working ?? 0, running.length);

  let icon: Image.ImageLike = { source: Icon.Compass, tintColor: Color.SecondaryText };
  let title: string | undefined;
  let summary = "Yab isn't running";
  if (error) {
    // The rows below may be left from the last successful read, so no count is shown as current.
    icon = { source: Icon.Warning, tintColor: Color.Orange };
    summary = data ? "Couldn't refresh Yab's status" : shorten(errorMessage(error), 80);
  } else if (status?.running) {
    if (waitingCount > 0) {
      icon = { source: Icon.Person, tintColor: Color.Orange };
      title = String(waitingCount);
      summary = `${plural(waitingCount, "task needs", "tasks need")} you`;
    } else if (workingCount > 0) {
      icon = { source: Icon.CircleProgress50, tintColor: Color.Blue };
      title = String(workingCount);
      summary = `${plural(workingCount, "task", "tasks")} running`;
    } else {
      icon = Icon.Compass;
      summary = status.hidden || status.headless ? "Yab is running in the background" : "Yab is open, nothing running";
    }
  }

  const renderSession = (session: YabSession) => {
    const appearance = sessionAppearance(session);
    const duration = formatDuration(session.started, session.finished);
    return (
      <MenuBarExtra.Item
        key={session.id}
        icon={{ source: appearance.icon, tintColor: appearance.color }}
        title={shorten(sessionTitle(session))}
        subtitle={duration}
        tooltip={`${appearance.label} · ${session.agent}`}
        onAction={() => openCommand("sessions", { sessionId: session.id })}
      />
    );
  };

  return (
    <MenuBarExtra icon={icon} title={title} tooltip={`Yab: ${summary}`} isLoading={isLoading}>
      <MenuBarExtra.Item title={summary} />
      {error && data ? <MenuBarExtra.Item title={shorten(errorMessage(error), 80)} /> : null}
      {error && data ? <MenuBarExtra.Item title="Showing the last known tasks" /> : null}
      {needsYou.length > 0 && (
        <MenuBarExtra.Section title="Needs You">{needsYou.map(renderSession)}</MenuBarExtra.Section>
      )}
      {running.length > 0 && <MenuBarExtra.Section title="Running">{running.map(renderSession)}</MenuBarExtra.Section>}
      {recent.length > 0 && <MenuBarExtra.Section title="Recent">{recent.map(renderSession)}</MenuBarExtra.Section>}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Run Agent Task…"
          icon={Icon.Play}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={() => openCommand("run-task")}
        />
        <MenuBarExtra.Item title="Agent Sessions" icon={Icon.BulletPoints} onAction={() => openCommand("sessions")} />
        <MenuBarExtra.Item
          title="Search Tabs"
          icon={Icon.MagnifyingGlass}
          onAction={() => openCommand("search-tabs")}
        />
        <MenuBarExtra.Item
          title="Open Yab"
          icon={Icon.AppWindow}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={bringYabForward}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
