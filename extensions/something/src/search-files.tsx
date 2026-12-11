import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchType,
  List,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { basename, dirname } from "node:path";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import {
  DaemonStatus,
  DaemonVersionError,
  PreferenceError,
  Match,
  describe,
  getStatus,
  isConnectionError,
  search,
  tildify,
} from "./daemon";
import { SetupHelp, UpgradeHelp } from "./setup-help";
import { WarningsSection, hasWarnings } from "./warnings";

const searchIcon = "search-icon.png";
const configureIcon = "config-search-icon.png";

const configureAction = (
  <Action
    title="Configure Search…"
    icon={configureIcon}
    shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
    onAction={async () => {
      try {
        await launchCommand({ name: "configure", type: LaunchType.UserInitiated });
      } catch (e) {
        await showFailureToast(e, { title: "Couldn't open Configure Search" });
      }
    }}
  />
);

function formatLatency(ms: number): string {
  return `${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`;
}

export default function Command() {
  const [text, setText] = useState("");
  const query = text.trim();
  const abortable = useRef<AbortController>(null);

  // Warnings show before the first query too
  const initial = usePromise(getStatus, [], { onError: () => {} });

  // A newer keystroke aborts the query still in flight. The old results stay up until the new
  // ones arrive. Errors show in the list, not as toasts.
  const {
    data: result,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (q: string) => {
      const start = performance.now();
      const { matches, status } = await search(q, abortable.current?.signal ?? new AbortController().signal);
      // Round trip of the query: connect, search, and every result read back
      return { matches, status, latencyMs: performance.now() - start };
    },
    [query],
    { execute: query !== "", abortable, keepPreviousData: true, onError: () => {} },
  );

  const searching = query !== "";
  const matches = searching ? (result?.matches ?? []) : [];
  const latencyMs = searching ? result?.latencyMs : undefined;
  // What the daemon said about itself last: its version and what it could not index
  const status = result?.status ?? initial.data;
  // Set when the daemon runs but is too old to talk to; cleared by a search that works
  const oldMessage =
    error instanceof DaemonVersionError
      ? describe(error)
      : initial.error instanceof DaemonVersionError && !result
        ? describe(initial.error)
        : undefined;
  const unreachable = searching && error !== undefined && isConnectionError(error);

  // Raycast keeps the selected row across renders when its id is still in the list, so a row
  // picked while typing stayed selected in the results of the finished query, wherever it ranked.
  // Each new set of results selects its top match instead; the arrow keys move it from there.
  // The selection is controlled only until the next change: echoing every move back through
  // selectedItemId would let an older id, arriving while a held arrow key keeps moving, pull the
  // highlight back.
  const [selectedId, setSelectedId] = useState<string>();
  const [shownResult, setShownResult] = useState(result);
  if (result !== shownResult) {
    setShownResult(result);
    setSelectedId(result?.matches[0]?.path);
  }

  return (
    <List
      isLoading={isLoading || initial.isLoading}
      filtering={false}
      onSearchTextChange={setText}
      selectedItemId={selectedId}
      onSelectionChange={() => {
        if (selectedId !== undefined) setSelectedId(undefined);
      }}
      searchBarPlaceholder="Fuzzy search files…"
    >
      {oldMessage ? (
        <UpgradeHelp message={oldMessage} />
      ) : searching && error instanceof PreferenceError ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Check Results per Search"
          description={describe(error)}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : unreachable ? (
        <SetupHelp />
      ) : searching && error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Can't reach something-daemon"
          description={describe(error)}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {configureAction}
            </ActionPanel>
          }
        />
      ) : !searching ? (
        <Empty status={status} title="Type to search every indexed file" />
      ) : matches.length === 0 && latencyMs !== undefined ? (
        <Empty status={status} title="No matches" description={formatLatency(latencyMs)} />
      ) : (
        <>
          <WarningsSection status={status} />
          <List.Section
            title={`${matches.length} ${matches.length === 1 ? "match" : "matches"}`}
            subtitle={latencyMs === undefined ? undefined : formatLatency(latencyMs)}
          >
            {matches.map((m) => (
              <MatchItem key={m.path} match={m} />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function MatchItem({ match }: { match: Match }) {
  const isDir = match.path.endsWith("/");
  const path = isDir && match.path.length > 1 ? match.path.slice(0, -1) : match.path;
  return (
    <List.Item
      id={match.path}
      title={basename(path) || path}
      subtitle={tildify(dirname(path))}
      icon={{ fileIcon: path }}
      quickLook={{ path }}
      actions={
        <ActionPanel>
          <Action.Open title="Open" target={path} />
          <Action.ShowInFinder path={path} />
          <Action.OpenWith path={path} />
          <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
          <Action.CopyToClipboard title="Copy Path" content={path} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action.CopyToClipboard
            title="Copy Name"
            content={basename(path)}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
          />
          {configureAction}
        </ActionPanel>
      }
    />
  );
}

/**
 * An empty list. An EmptyView only shows while there are no rows at all, so when there are
 * warnings to show they come first, followed by a plain row saying what the view would.
 */
function Empty({ status, title, description }: { status?: DaemonStatus; title: string; description?: string }) {
  if (!hasWarnings(status)) {
    return (
      <List.EmptyView
        icon={searchIcon}
        title={title}
        description={description}
        actions={<ActionPanel>{configureAction}</ActionPanel>}
      />
    );
  }
  return (
    <>
      <WarningsSection status={status} />
      <List.Section>
        <List.Item
          icon={searchIcon}
          title={title}
          subtitle={description}
          actions={<ActionPanel>{configureAction}</ActionPanel>}
        />
      </List.Section>
    </>
  );
}
