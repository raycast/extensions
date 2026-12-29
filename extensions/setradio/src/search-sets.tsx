import { Action, ActionPanel, openExtensionPreferences, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { CliMissingError, formatDuration, INSTALL_HINT, thumbnail, watchUrl } from "./lib/cli";
import { describeError, EMBER, seedMessage, sr, titleOf, withToast } from "./lib/setradio";
import type { Track } from "./lib/types";

// A search runs yt-dlp inside the app and can't be cancelled from here, so wait for a pause in typing.
const DEBOUNCE_MS = 700;
const MIN_CHARS = 3;

const shortcuts = {
  steer: { modifiers: ["opt"], key: "return" },
  youtube: { modifiers: ["cmd"], key: "o" },
  copy: { modifiers: ["cmd", "shift"], key: "c" },
} satisfies Record<string, Keyboard.Shortcut>;

export default function Command() {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  const { data, isLoading, error, revalidate } = usePromise((q: string) => sr("search", [q]), [query], {
    execute: query.length >= MIN_CHARS,
  });

  const results = query.length >= MIN_CHARS ? (data ?? []) : [];

  const actions = (t: Track) => (
    <ActionPanel>
      <ActionPanel.Section title={titleOf(t)}>
        <Action
          title="Play Next"
          icon={Icon.Plus}
          onAction={() =>
            withToast(
              `Fetching ${titleOf(t)}…`,
              () => sr("next", [t.id]),
              (r) => `⏭ Plays next: ${titleOf(r.set)}`,
              { closeWindow: true },
            )
          }
        />
        <Action
          title="Play Now"
          icon={Icon.Play}
          onAction={() =>
            withToast(
              `Fetching ${titleOf(t)}…`,
              () => sr("playnow", [t.id]),
              (r) => `▶ Playing: ${titleOf(r.set)}`,
              { closeWindow: true },
            )
          }
        />
        <Action
          title="Steer"
          icon={Icon.Compass}
          shortcut={shortcuts.steer}
          onAction={() => withToast("Steering…", () => sr("seed", [t.id]), seedMessage, { closeWindow: true })}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open on YouTube" url={watchUrl(t.id)} shortcut={shortcuts.youtube} />
        <Action.CopyToClipboard title="Copy Link" content={watchUrl(t.id)} shortcut={shortcuts.copy} />
      </ActionPanel.Section>
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading || text.trim() !== query}
      filtering={false}
      throttle
      onSearchTextChange={setText}
      searchBarPlaceholder="Search YouTube for DJ sets…"
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: EMBER }}
          title="Search failed"
          description={error instanceof CliMissingError ? `Install SetRadio: ${INSTALL_HINT}` : describeError(error)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : query.length < MIN_CHARS ? (
        <List.EmptyView
          icon={{ source: Icon.MagnifyingGlass, tintColor: EMBER }}
          title="Search for a DJ set"
          description="Artist, venue or series, e.g. “kerri chandler boiler room”. Only long sets are shown."
        />
      ) : (
        <List.EmptyView icon={Icon.Music} title={isLoading ? "Searching YouTube…" : "No sets found"} />
      )}
      {results.map((t) => (
        <List.Item
          key={t.id}
          icon={{ source: thumbnail(t.id), fallback: Icon.Music }}
          title={titleOf(t)}
          subtitle={t.channel}
          accessories={[{ text: formatDuration(t.duration_s), icon: Icon.Clock }]}
          actions={actions(t)}
        />
      ))}
    </List>
  );
}
