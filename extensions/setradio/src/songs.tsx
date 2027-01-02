import { Action, ActionPanel, openExtensionPreferences, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { CliMissingError, INSTALL_HINT } from "./lib/cli";
import { describeError, EMBER, sr } from "./lib/setradio";

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(() => sr("songs", ["recent", 500]));
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter your songs…">
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: EMBER }}
          title="Couldn't load your songs"
          description={error instanceof CliMissingError ? `Install SetRadio: ${INSTALL_HINT}` : describeError(error)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Music}
          title="No songs yet"
          description="They appear as you listen to sets with tracklists."
        />
      )}
      {(data ?? []).map((s) => (
        <List.Item
          key={`${s.set_id}-${s.position_s}-${s.name}`}
          icon={s.saved ? { source: Icon.Heart, tintColor: EMBER } : Icon.Music}
          title={s.name}
          subtitle={s.set_title}
          accessories={s.plays > 1 ? [{ text: `×${s.plays}` }] : []}
          actions={
            <ActionPanel title={s.name}>
              <Action.OpenInBrowser title="Hear It in the Set" url={s.listen} />
              {s.beatport && <Action.OpenInBrowser title="Find on Beatport" url={s.beatport} />}
              {s.bandcamp && <Action.OpenInBrowser title="Find on Bandcamp" url={s.bandcamp} />}
              {s.apple_music && <Action.OpenInBrowser title="Find on Apple Music" url={s.apple_music} />}
              <Action.CopyToClipboard title="Copy Name" content={s.name} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
