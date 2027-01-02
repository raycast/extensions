import { Action, ActionPanel, Icon, Widget, openExtensionPreferences } from "@raycast/api";
import { GarminError } from "./garmin";

export function GarminActions({ revalidate }: { revalidate: () => void }) {
  return (
    <ActionPanel>
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      <Action.OpenInBrowser title="Open Garmin Connect" url="https://connect.garmin.com/modern/" />
      <Action title="Open Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

export function GarminEmptyState({ error }: { error?: Error }) {
  if (error instanceof GarminError && error.kind === "no-key") {
    return <Widget.EmptyState title="Add your API key" subtitle="Press ↩ to open the settings" />;
  }
  if (error instanceof GarminError && error.kind === "auth") {
    return <Widget.EmptyState title="API key rejected" subtitle="Create a new key, then press ↩" />;
  }
  if (error) {
    return <Widget.EmptyState title="Couldn't load Garmin data" subtitle={error.message} />;
  }
  return <Widget.EmptyState title="No data yet" subtitle="Sync your watch with Garmin Connect" />;
}

/** When the key is missing or rejected, the primary action should lead to the settings. */
export function primaryActions(error: Error | undefined, revalidate: () => void) {
  if (error instanceof GarminError && (error.kind === "no-key" || error.kind === "auth")) {
    return (
      <ActionPanel>
        <Action title="Open Widget Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
        <Action.OpenInBrowser title="Get an API Key" url="https://connect.garmin.com/modern/" />
      </ActionPanel>
    );
  }
  return <GarminActions revalidate={revalidate} />;
}
