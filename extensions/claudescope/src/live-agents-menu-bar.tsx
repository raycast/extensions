import { Color, Icon, LaunchType, MenuBarExtra, environment, launchCommand, showHUD } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { ClaudeScopeError, LiveSession, listLiveSessions, openClaudeScope, reuseLoginShell } from "./lib/claudescope";
import {
  LiveCounts,
  countLiveSessions,
  countsTitle,
  countsTooltip,
  groupLiveSessions,
  lastCounts,
  stateLabel,
} from "./lib/live";
import { agentTag, clip, sessionIcon } from "./lib/ui";

const TITLE_LENGTH = 60;

reuseLoginShell();

/** A toast needs the Raycast window, which is closed while the menu is open. */
async function openFromMenu(sessionId?: string): Promise<void> {
  try {
    await openClaudeScope(sessionId);
    await showHUD(sessionId ? "Opened session in ClaudeScope" : "Opened ClaudeScope");
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : String(error));
  }
}

/** Background runs stay silent: a message every 30 seconds would be noise. */
function tellUser(message: string): void {
  if (environment.launchType === LaunchType.UserInitiated) void showHUD(message);
}

// Failures that pass on their own; anything else leaves nothing to count.
function isTransient(error: unknown): boolean {
  return (
    error instanceof ClaudeScopeError &&
    (error.kind === "not-responding" || error.kind === "indexing" || error.kind === "command")
  );
}

export default function Command() {
  // Only counts are stored: session titles come from transcripts and stay out of Raycast's cache.
  const [stored, setStored] = useCachedState<LiveCounts | null>("live-counts", null);
  const { data, error, isLoading } = usePromise(() => listLiveSessions(undefined, false), [], {
    onData: (response) => {
      const counts = countLiveSessions(response, Date.now());
      setStored(counts);
      if (!counts) tellUser("No live agents");
    },
    onError: (failure) => {
      if (!isTransient(failure)) setStored(null);
      tellUser(failure.message);
    },
  });

  const now = Date.now();
  const counts = data ? countLiveSessions(data, now) : isLoading || isTransient(error) ? lastCounts(stored, now) : null;
  if (!counts) return isLoading ? <MenuBarExtra isLoading /> : null;

  const sections = data ? groupLiveSessions(data) : undefined;

  function item(session: LiveSession) {
    const { meta } = session;
    return (
      <MenuBarExtra.Item
        key={meta.id}
        icon={sessionIcon(session, now)}
        title={clip(meta.title, TITLE_LENGTH) || "Untitled Session"}
        subtitle={[meta.projectDisplayName, stateLabel(session, now)].filter(Boolean).join(" · ")}
        // Raycast mixes up the actions of items that are identical, so each one names its session.
        tooltip={`${agentTag(meta.connectorId).value} · ${meta.id}`}
        onAction={() => openFromMenu(meta.id)}
      />
    );
  }

  return (
    <MenuBarExtra
      icon={{ source: "menu-bar-icon.svg", tintColor: Color.PrimaryText }}
      title={countsTitle(counts)}
      tooltip={countsTooltip(counts, error ? now : undefined)}
      isLoading={isLoading}
    >
      {error ? <MenuBarExtra.Item icon={Icon.Warning} title={error.message} /> : null}
      {isLoading && !data ? <MenuBarExtra.Item title="Loading…" /> : null}
      {sections?.idle.length ? (
        <MenuBarExtra.Section title="Waiting for You">{sections.idle.map(item)}</MenuBarExtra.Section>
      ) : null}
      {sections?.working.length ? (
        <MenuBarExtra.Section title="Working">{sections.working.map(item)}</MenuBarExtra.Section>
      ) : null}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Show Live Agents"
          icon={Icon.List}
          onAction={() =>
            launchCommand({ name: "live-agents", type: LaunchType.UserInitiated }).catch(() =>
              showHUD("Enable ClaudeScope Live Agents in Raycast settings first"),
            )
          }
        />
        <MenuBarExtra.Item title="Open ClaudeScope" icon={Icon.AppWindow} onAction={() => openFromMenu()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
