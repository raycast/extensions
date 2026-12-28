import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  getPreferenceValues,
  openExtensionPreferences,
  popToRoot,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import {
  CliError,
  clock,
  elapsed,
  getStatus,
  getSuggestions,
  label,
  openSettings,
  resolveCliPath,
  startActivity,
  stopAndDescribe,
} from "./cli";
import { NOW_ID, buildView, wasAlreadyRunning, type Row } from "./list";

const STOP_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "s" },
  Windows: { modifiers: ["ctrl", "shift"], key: "s" },
};

/** Ticks once a second, so the running time moves. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function Problem(props: { error: Error; cli: string; onRetry: () => void }) {
  const problem = props.error instanceof CliError ? props.error.problem : "failed";
  const title =
    problem === "not-found"
      ? "nowish-cli not found"
      : problem === "turned-off"
        ? "Turned off in Nowish"
        : problem === "unreachable"
          ? "Couldn't reach Nowish"
          : "Something went wrong";
  const description =
    problem === "not-found"
      ? `Install Nowish, or set the nowish-cli path in this extension's preferences.\nLooked at: ${props.cli}`
      : problem === "turned-off"
        ? "Turn on “Raycast & command line” in Nowish → Settings."
        : props.error.message;

  async function settings() {
    try {
      await openSettings(props.cli);
      await showHUD("Opened Nowish settings");
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't open Nowish" });
    }
  }

  const prefs = <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />;
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={description}
      actions={
        <ActionPanel>
          {problem === "turned-off" ? (
            <Action title="Open Nowish Settings" icon={Icon.Gear} onAction={settings} />
          ) : problem === "not-found" ? (
            prefs
          ) : (
            <>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={props.onRetry} />
              {prefs}
            </>
          )}
        </ActionPanel>
      }
    />
  );
}

export default function StartActivity(props: LaunchProps<{ arguments: Arguments.StartActivity }>) {
  const cli = resolveCliPath(getPreferenceValues<Preferences>().cliPath);
  const argument = (props.arguments?.activity ?? "").trim();
  const [text, setText] = useState(argument || props.fallbackText || "");
  const [starting, setStarting] = useState(!!argument);
  const now = useNow();

  // The Problem view explains errors; usePromise's default would add a toast on every refresh.
  const status = usePromise(async (path: string) => ({ status: await getStatus(path), at: Date.now() }), [cli], {
    onError: () => {},
  });
  // Keep the Now row honest if the activity is stopped or switched elsewhere.
  const revalidateStatus = status.revalidate;
  // Timed from the end of the last refresh, so a slow one is never overlapped.
  useEffect(() => {
    if (status.isLoading) return;
    const timer = setTimeout(revalidateStatus, 5000);
    return () => clearTimeout(timer);
  }, [status.isLoading, revalidateStatus]);
  const suggestions = usePromise(
    async (path: string, input: string) => ({ input, list: await getSuggestions(path, input) }),
    [cli, text],
    {
      // Wait for status so a cold start launches Nowish once, not from two processes at once.
      execute: !!status.data,
      onError: () => {},
    },
  );

  async function start(input: string) {
    const value = input.trim();
    if (!value) return;
    setStarting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Starting…" });
    try {
      const s = await startActivity(cli, value);
      const name = s.current ? label(s.current) : value;
      await showHUD(`${wasAlreadyRunning(s.current, s.now_ms) ? "Already timing" : "Started"}: ${name}`);
      await popToRoot({ clearSearchBar: true });
    } catch (e) {
      // The text stays in the search bar, so Enter tries again.
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't start";
      toast.message = errorText(e);
      setStarting(false);
    }
  }

  const launched = useRef(false);
  useEffect(() => {
    // Wait for the first status, so a cold start launches Nowish once.
    if (launched.current || !argument || (!status.data && !status.error)) return;
    launched.current = true;
    if (status.data) void start(argument);
    // Show the Problem view. The text stays in the search bar; nothing starts on its own later.
    else setStarting(false);
  }, [argument, status.data, status.error]);

  async function stop() {
    try {
      await showHUD(await stopAndDescribe(cli));
      await popToRoot({ clearSearchBar: true });
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't stop" });
    }
  }

  const error = starting ? undefined : (status.error ?? suggestions.error);
  const current = status.data?.status.current ?? null;
  const ran = status.data ? elapsed(status.data.status, status.data.at, now) : null;
  const view = buildView(text, current, suggestions.data?.list ?? [], suggestions.data !== undefined);
  // The rows still answer earlier text. Compared, not isLoading, which lags one render.
  const stale = suggestions.data !== undefined && suggestions.data.input !== text;

  const stopAction = () =>
    current && <Action title="Stop Timing" icon={Icon.Stop} shortcut={STOP_SHORTCUT} onAction={stop} />;

  function actions(row: Row) {
    if (row.kind === "tag") {
      // The value already ends with a space; it completes the input and starts nothing.
      // While stale it does nothing, but stays so Stop Timing doesn't become the default.
      return (
        <ActionPanel>
          <Action title="Use Tag" icon={Icon.Tag} onAction={() => !stale && setText(row.value)} />
          {stopAction()}
        </ActionPanel>
      );
    }
    return (
      <ActionPanel>
        <Action title="Start Activity" icon={Icon.Play} onAction={() => start(row.value)} />
        {row.kind !== "start" && (
          <Action title="Edit Before Starting" icon={Icon.Pencil} onAction={() => setText(row.value)} />
        )}
        {stopAction()}
      </ActionPanel>
    );
  }

  function item(row: Row) {
    return (
      <List.Item
        key={row.id}
        id={row.id}
        icon={
          row.kind === "tag"
            ? Icon.Tag
            : row.kind === "start"
              ? Icon.Play
              : row.kind === "note"
                ? Icon.Text
                : Icon.Clock
        }
        title={row.kind === "start" ? `Start “${row.value}”` : row.value}
        accessories={row.running ? [{ tag: "Now", icon: Icon.CircleFilled }] : []}
        actions={actions(row)}
      />
    );
  }

  return (
    <List
      isLoading={starting || (status.isLoading && !status.data) || suggestions.isLoading}
      filtering={false}
      throttle
      searchText={text}
      onSearchTextChange={setText}
      selectedItemId={view.selectedId}
      searchBarPlaceholder="What are you doing now? Add #tags"
    >
      {error ? (
        <Problem
          error={error}
          cli={cli}
          onRetry={() => {
            // Never both: a cold start would launch Nowish twice. Suggestions follow the status by themselves.
            if (status.data) suggestions.revalidate();
            else status.revalidate();
          }}
        />
      ) : (
        <>
          {view.now && current && (
            <List.Section title="Now">
              <List.Item
                id={NOW_ID}
                icon={Icon.Clock}
                title={label(current)}
                accessories={ran !== null ? [{ text: clock(ran) }] : []}
                actions={
                  <ActionPanel>
                    {/* Selected without the user moving here, so Enter must not stop the timer. */}
                    {view.selectedId === NOW_ID && (
                      <Action
                        title="Edit Before Starting"
                        icon={Icon.Pencil}
                        onAction={() => setText(label(current))}
                      />
                    )}
                    {stopAction()}
                  </ActionPanel>
                }
              />
            </List.Section>
          )}
          {view.sections.map((section) => (
            <List.Section key={section.title} title={section.title}>
              {section.rows.map(item)}
            </List.Section>
          ))}
        </>
      )}
    </List>
  );
}
