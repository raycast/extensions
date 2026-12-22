import {
  Action,
  Icon,
  LaunchType,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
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
  return (
    <Action
      title={search ? "Search Movies" : "View Diary"}
      icon={search ? Icon.MagnifyingGlass : Icon.Book}
      onAction={() => launchCommand({ name, type: LaunchType.UserInitiated })}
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
