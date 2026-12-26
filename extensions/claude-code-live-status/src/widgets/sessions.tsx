import {
  Action,
  ActionPanel,
  Cache,
  closeMainWindow,
  Color,
  environment,
  getFrontmostApplication,
  getPreferenceValues,
  Icon,
  open,
  showHUD,
  Widget,
} from "@raycast/api";
import { homedir } from "node:os";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  defaultFolders,
  emptyMemory,
  findOwningApp,
  loadSessions,
  type Memory,
  type Result,
  type Session,
  type State,
} from "../sessions";

const CLAUDE = "com.anthropic.claudefordesktop";
const MOST_ITEMS = 12;
const REFRESH = 1500;

const look: Record<State, { icon: Icon; color: Color; label: string }> = {
  attention: { icon: Icon.CircleFilled, color: Color.Orange, label: "Needs you" },
  ready: { icon: Icon.CheckCircle, color: Color.Green, label: "Finished" },
  working: { icon: Icon.CircleProgress50, color: Color.Blue, label: "Working" },
  idle: { icon: Icon.Circle, color: Color.SecondaryText, label: "Idle" },
};

const cache = new Cache();
const memoryKey = `memory-${environment.extensionName}-1`;

function recall(): Memory {
  try {
    return { ...emptyMemory(), ...JSON.parse(cache.get(memoryKey) ?? "{}") };
  } catch {
    return emptyMemory();
  }
}

function age(since: number): string {
  const minutes = Math.floor((Date.now() - since) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
}

async function openSession(session: Session) {
  await closeMainWindow();
  if (session.desktopId) return open(`claude://claude.ai/epitaxy/${session.desktopId}`);
  const app = await findOwningApp(session.pid).catch(() => undefined);
  if (app) return open(app);
  await showHUD("This session has no window of its own, look in tmux or a remote terminal");
}

export default function Sessions() {
  const preferences = getPreferenceValues<Preferences>();
  const configFolder =
    preferences.configFolder
      ?.trim()
      .replace(/^~(?=\/|$)/, homedir())
      .replace(/(.)\/+$/, "$1") || defaultFolders.config;
  const memory = useRef<Memory>(null);
  memory.current ??= recall();
  const [result, setResult] = useState<Result>();
  const drawn = useRef("");

  const refresh = useCallback(async () => {
    const known = memory.current!;
    let next: Result;
    try {
      const front = await getFrontmostApplication().catch(() => undefined);
      next = await loadSessions(known, {
        configFolder,
        desktopFolder: defaultFolders.desktop,
        watchingDesktop: front?.bundleId === CLAUDE,
      });
    } catch (error) {
      next = { kind: "error", message: error instanceof Error ? error.message : String(error) };
    }
    const saved = JSON.stringify(known);
    if (saved !== cache.get(memoryKey)) cache.set(memoryKey, saved);
    // Raycast may stop a widget that keeps rendering without a change, so draw only what looks different.
    const ages = next.kind === "ok" ? next.sessions.map((session) => age(session.since)) : [];
    const drawing = JSON.stringify([next, ages]);
    if (drawing === drawn.current) return;
    drawn.current = drawing;
    setResult(next);
  }, [configFolder]);

  useEffect(() => {
    let timer: NodeJS.Timeout | undefined;
    let stopped = false;
    const tick = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(tick, REFRESH);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  const markAsSeen = async (sessions: Session[]) => {
    for (const session of sessions) memory.current!.seen[session.id] = session.endedAt;
    await refresh();
  };

  const all = result?.kind === "ok" ? result.sessions : [];
  const shown = all.filter((session) => session.state !== "idle" || preferences.showIdle).slice(0, MOST_ITEMS);
  const finished = all.filter((session) => session.state === "ready");

  return (
    <Widget.List
      isLoading={result === undefined}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {result?.kind === "missing" ? (
            <Action.OpenInBrowser title="Get Claude Code" url="https://claude.com/claude-code" />
          ) : (
            <Action
              title="Open Claude"
              icon={Icon.AppWindow}
              onAction={async () => {
                await closeMainWindow();
                await open("claude://").catch(() => showHUD("The Claude desktop app isn't installed"));
              }}
            />
          )}
        </ActionPanel>
      }
    >
      <EmptyState result={result} />
      {shown.map((session) => (
        <Widget.List.Item
          key={session.id}
          id={session.id}
          title={session.title}
          subtitle={session.detail}
          icon={{
            value: { source: look[session.state].icon, tintColor: look[session.state].color },
            tooltip: look[session.state].label,
          }}
          accessories={[{ text: age(session.since), tooltip: session.folder }]}
          actions={
            <ActionPanel>
              <Action
                title="Open Session"
                icon={Icon.ArrowRight}
                onAction={async () => {
                  await openSession(session);
                  if (session.state === "ready") await markAsSeen([session]);
                }}
              />
              {session.state === "ready" && (
                <Action title="Mark as Seen" icon={Icon.Eye} onAction={() => markAsSeen([session])} />
              )}
              {finished.length > 1 && (
                <Action title="Mark All as Seen" icon={Icon.CheckList} onAction={() => markAsSeen(finished)} />
              )}
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

function EmptyState({ result }: { result?: Result }) {
  if (result?.kind === "missing")
    return <Widget.EmptyState title="Claude Code not found" subtitle="Install it, or set its folder in the settings" />;
  if (result?.kind === "error") return <Widget.EmptyState title="Can't read sessions" subtitle={result.message} />;
  const idle = result?.sessions.length ?? 0;
  if (idle === 0) return <Widget.EmptyState title="No sessions running" subtitle="Start one in Claude Code" />;
  return (
    <Widget.EmptyState
      title="Nothing needs you"
      subtitle={idle === 1 ? "1 session is idle" : `${idle} sessions are idle`}
    />
  );
}
