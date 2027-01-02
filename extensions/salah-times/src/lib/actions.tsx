import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  launchCommand,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { redetectPlace } from "./location";
import { getPrefs } from "./preferences";

/** The actions every Salah Times card shares. The first, opening the week view, runs on click. */
export function CardActions() {
  return (
    <ActionPanel>
      <Action
        title="Open Week View"
        icon={Icon.Calendar}
        onAction={() => launchCommand({ name: "week", type: LaunchType.UserInitiated })}
      />
      <Action
        title="Detect Location Again"
        icon={Icon.Pin}
        onAction={async () => {
          if (getPrefs().city?.trim()) {
            await showToast({
              style: Toast.Style.Failure,
              title: "Using the city from preferences",
              message: "Clear it there to detect your location.",
            });
            return;
          }
          await redetectPlace();
          await showToast({
            style: Toast.Style.Success,
            title: "Location will update on the next refresh",
          });
        }}
      />
      <Action title="Open Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

/** What a card says while it has no times to show. */
export function emptyText(error: Error | undefined, city: string | undefined): { title: string; subtitle: string } {
  if (!error) return { title: "Finding your location…", subtitle: "One lookup, then times are worked out offline." };
  if (city?.trim())
    return { title: `Couldn't look up ${city.trim()}`, subtitle: "Check the spelling or your connection." };
  return { title: "No location yet", subtitle: "Press Enter to set your city." };
}

/** For a card that has no location yet: setting a city is the fix. */
export function SetUpActions() {
  return (
    <ActionPanel>
      <Action title="Set Your City" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}
