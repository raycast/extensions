import {
  Action,
  Icon,
  LaunchType,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { loadDiary, username } from "./diary-data";

export function useDiary() {
  const input = getPreferenceValues<Preferences>().username;
  const user = username(input);
  const result = useCachedPromise(loadDiary, [user ?? ""], {
    execute: !!user,
    onError: () => {},
  });
  return {
    ...result,
    data: user ? result.data : undefined,
    user,
    setup: input?.trim()
      ? "Check your username"
      : "Set your Letterboxd username",
  };
}

export const Command = { Films: "search-movies-page", Diary: "diary" } as const;
export function Launch({
  name,
}: {
  name: (typeof Command)[keyof typeof Command];
}) {
  const search = name === Command.Films;
  const title = search ? "Search Movies" : "View Diary";
  return (
    <Action
      title={title}
      icon={search ? Icon.MagnifyingGlass : Icon.Book}
      onAction={async () => {
        try {
          await launchCommand({ name, type: LaunchType.UserInitiated });
        } catch (error) {
          await showFailureToast(error, { title: `Could not open ${title}` });
        }
      }}
    />
  );
}
export function Settings() {
  return (
    <Action
      title="Set Letterboxd Username"
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
    />
  );
}
