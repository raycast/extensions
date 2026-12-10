import { homedir } from "os";
import { join } from "path";

import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useMemo } from "react";

import { orionProfileToRead, readOrionBookmarks, readOrionProfiles } from "../utils/orionBookmarks";
import { BROWSERS_BUNDLE_ID, type BrowserId } from "./useAvailableBrowsers";

type UseOrionBookmarksOptions = {
  basePath?: string;
  browserBundleId?: BrowserId;
  profileStateKey?: string;
};

export default function useOrionBookmarks(
  enabled: boolean,
  {
    basePath = join(homedir(), "Library", "Application Support", "Orion"),
    browserBundleId = BROWSERS_BUNDLE_ID.orion,
    profileStateKey = "orion-profile",
  }: UseOrionBookmarksOptions = {},
) {
  const [currentProfile, setCurrentProfile] = useCachedState(profileStateKey, "");

  const { data: profiles, mutate: mutateProfiles } = useCachedPromise(
    async (enabled: boolean) => {
      if (!enabled) {
        return;
      }

      const found = await readOrionProfiles(basePath);
      const nextProfile = orionProfileToRead(found, currentProfile);
      if (nextProfile !== currentProfile) {
        setCurrentProfile(nextProfile);
      }

      return found;
    },
    [enabled],
  );

  const { data, isLoading, mutate, error } = useCachedPromise(
    async (profile: string, enabled: boolean) => {
      if (!enabled) {
        return;
      }

      return readOrionBookmarks(basePath, profile);
    },
    [currentProfile, enabled],
  );

  const bookmarks = useMemo(
    () => (data?.bookmarks ?? []).map((bookmark) => ({ ...bookmark, browser: browserBundleId })),
    [data, browserBundleId],
  );
  const folders = useMemo(
    () => (data?.folders ?? []).map((folder) => ({ ...folder, browser: browserBundleId })),
    [data, browserBundleId],
  );

  return {
    bookmarks,
    folders,
    isLoading,
    mutate: async () => {
      await Promise.all([mutate(), mutateProfiles()]);
    },
    error,
    profiles: profiles ?? [],
    currentProfile,
    setCurrentProfile,
  };
}
