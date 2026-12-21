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
import { usePromise } from "@raycast/utils";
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
  stopTiming,
  type Current,
} from "./cli";
import { NOW_ID, buildView, wasAlreadyRunning, type Row } from "./list";

type Prefs = { cliPath?: string };

const STOP_SHORTCUT: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "s" };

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
      await showToast({ style: Toast.Style.Failure, title: "Couldn't open Nowish", message: errorText(e) });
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

export default function StartActivity(props: LaunchProps<{ arguments: { activity?: string } }>) {
  const cli = resolveCliPath(getPreferenceValues<Prefs>().cliPath);
  const argument = props.arguments?.activity?.trim() ?? "";
  const [text, setText] = useState(argument || props.fallbackText || "");
  const [starting, setStarting] = useState(!!argument);
  const now = useNow();

  const status = usePromise(async (path: string) => ({ status: await getStatus(path), at: Date.now() }), [cli]);
  const suggestions = usePromise((path: string, input: string) => getSuggestions(path, input), [cli, text], {
    // Wait for status so a cold start launches Nowish once, not from two processes at once.
    execute: !!status.data,
  });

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
    if (launched.current || !argument) return;
    launched.current = true;
    void start(argument);
  }, []);

  async function stop(current: Current, ranMs: number | null) {
    try {
      await stopTiming(cli);
      await showHUD(`Stopped: ${label(current)}${ranMs !== null ? ` · ${clock(ranMs)}` : ""}`);
      await popToRoot({ clearSearchBar: true });
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Couldn't stop", message: errorText(e) });
    }
  }

  const error = starting ? undefined : (status.error ?? suggestions.error);
  const current = status.data?.status.current ?? null;
  const ran = status.data ? elapsed(status.data.status, status.data.at, now) : null;
  const view = buildView(text, current, suggestions.data ?? [], suggestions.data !== undefined);

  const stopAction = (secondary: boolean) =>
    current && (
      <Action
        title="Stop Timing"
        icon={Icon.Stop}
        shortcut={secondary ? STOP_SHORTCUT : undefined}
        onAction={() => stop(current, ran)}
      />
    );

  function actions(row: Row) {
    if (row.kind === "tag") {
      // The value already ends with a space; it completes the input and starts nothing.
      return (
        <ActionPanel>
          <Action title="Use Tag" icon={Icon.Tag} onAction={() => setText(row.value)} />
          {stopAction(true)}
        </ActionPanel>
      );
    }
    return (
      <ActionPanel>
        <Action title="Start Activity" icon={Icon.Play} onAction={() => start(row.value)} />
        {row.kind !== "start" && (
          <Action title="Edit Before Starting" icon={Icon.Pencil} onAction={() => setText(row.value)} />
        )}
        {stopAction(true)}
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
      isLoading={starting || status.isLoading || suggestions.isLoading}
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
            status.revalidate();
            suggestions.revalidate();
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
                actions={<ActionPanel>{stopAction(false)}</ActionPanel>}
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
