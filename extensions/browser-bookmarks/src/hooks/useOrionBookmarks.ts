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

  const {
    data: profiles,
    isLoading: isLoadingProfiles,
    mutate: mutateProfiles,
    error: profilesError,
  } = useCachedPromise(
    async (path: string, isEnabled: boolean) => {
      if (!isEnabled) {
        return;
      }

      const found = await readOrionProfiles(path);
      const nextProfile = orionProfileToRead(found, currentProfile);
      if (nextProfile !== currentProfile) {
        setCurrentProfile(nextProfile);
      }

      return found;
    },
    [basePath, enabled],
  );

  const {
    data,
    isLoading: isLoadingBookmarks,
    mutate,
    error: bookmarksError,
  } = useCachedPromise(
    async (path: string, profile: string, isEnabled: boolean) => {
      if (!isEnabled) {
        return;
      }

      return readOrionBookmarks(path, profile);
    },
    [basePath, currentProfile, enabled],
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
    isLoading: isLoadingProfiles || isLoadingBookmarks,
    mutate: async () => {
      await Promise.all([mutate(), mutateProfiles()]);
    },
    error: profilesError || bookmarksError,
    profiles: profiles ?? [],
    currentProfile,
    setCurrentProfile,
  };
}
