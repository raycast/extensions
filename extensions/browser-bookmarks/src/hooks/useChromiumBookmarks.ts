import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { getSearchFolder } from "../utils/bookmarkSearch";
import { loadChromiumFavicons } from "../utils/chromiumFavicons";
import { getChromiumFaviconSignature, getChromiumSourceSignature } from "../utils/chromiumSourceSignature";
import {
  getChromiumProfiles,
  readChromiumBookmarks,
  type ChromiumBookmarkFolder as BookmarkFolder,
  type ChromiumBookmarkItem as BookmarkItem,
} from "../utils/chromiumProfiles";

function getBookmarks(bookmark: BookmarkFolder | BookmarkItem, hierarchy = "") {
  const bookmarks = [];

  if (bookmark.type === "folder") {
    bookmark.children?.map((child) => {
      bookmarks.push(...getBookmarks(child, hierarchy === "" ? bookmark.name : `${hierarchy}/${bookmark.name}`));
    });
  }

  if (bookmark.type === "url") {
    bookmarks.push({
      id: bookmark.guid,
      title: bookmark.name,
      url: bookmark.url,
      folder: hierarchy,
    });
  }

  return bookmarks;
}

function getBookmarksWithSearchFolder(root: BookmarkFolder | undefined) {
  return root
    ? getBookmarks(root).map((bookmark) => ({ ...bookmark, searchFolder: getSearchFolder(root.name, bookmark.folder) }))
    : [];
}

type Folder = {
  id: string;
  title: string;
};

function getFolders(bookmark: BookmarkFolder | BookmarkItem, hierarchy = ""): Folder[] {
  const folders: Folder[] = [];

  if (bookmark.type === "folder") {
    const title = hierarchy === "" ? bookmark.name : `${hierarchy}/${bookmark.name}`;

    return [
      { title, id: bookmark.guid },
      ...(bookmark.children?.map((child) => getFolders(child, title)) || []).flat(),
    ];
  }

  return folders;
}

type UseChromiumBookmarksParams = {
  path: string;
  browserIcon: string;
  browserName: string;
  browserBundleId: string;
};

export default function useChromiumBookmarks(
  enabled: boolean,
  { path, browserIcon, browserName, browserBundleId }: UseChromiumBookmarksParams,
) {
  const [storedCurrentProfile, setCurrentProfile] = useCachedState(`${browserName}-profile`, "");
  const lastKnownSourceSignatureRef = useRef<string | undefined>(undefined);
  const lastKnownFaviconSignatureRef = useRef<string | undefined>(undefined);
  const isCheckingForChangesRef = useRef(false);

  const {
    data: profilesData,
    isLoading: isLoadingProfiles,
    mutate: mutateProfiles,
    error: profilesError,
  } = useCachedPromise(
    async (isEnabled, currentPath) => {
      if (!isEnabled) {
        return { profiles: [], defaultProfile: "" };
      }

      return getChromiumProfiles(currentPath);
    },
    [enabled, path],
  );

  const profiles = profilesData?.profiles || [];
  const isStoredProfileValid = profiles.some((profile) => profile.path === storedCurrentProfile);
  const currentProfile =
    storedCurrentProfile && isStoredProfileValid ? storedCurrentProfile : profilesData?.defaultProfile || "";

  useEffect(() => {
    if (!enabled || !profilesData?.defaultProfile) {
      return;
    }

    if (storedCurrentProfile === "" || !isStoredProfileValid) {
      setCurrentProfile(profilesData.defaultProfile);
    }
  }, [enabled, isStoredProfileValid, profilesData, setCurrentProfile, storedCurrentProfile]);

  const {
    data,
    isLoading: isLoadingBookmarks,
    mutate: mutateBookmarkData,
    error: bookmarksError,
  } = useCachedPromise(
    async (profile, isEnabled, currentPath) => {
      if (!profile || !isEnabled) {
        return;
      }

      // Only the flattened lists are cached: the raw file also holds sync metadata and can be several megabytes.
      const root = await readChromiumBookmarks(currentPath, profile);
      if (!root) {
        return;
      }

      const toolbarRoot = root.roots.bookmark_bar;
      const otherRoot = root.roots.other;

      return {
        bookmarks: [...getBookmarksWithSearchFolder(toolbarRoot), ...getBookmarksWithSearchFolder(otherRoot)],
        folders: [...(toolbarRoot ? getFolders(toolbarRoot) : []), ...(otherRoot ? getFolders(otherRoot) : [])],
      };
    },
    [currentProfile, enabled, path],
  );

  const rawBookmarks = useMemo(() => {
    return (data?.bookmarks ?? []).map((bookmark) => {
      return {
        ...bookmark,
        id: `${bookmark.id}-${browserBundleId}`,
        browser: browserBundleId,
      };
    });
  }, [data, browserBundleId]);

  // The URLs are passed as one string: useCachedPromise hashes its arguments on every render, and hashing
  // thousands of bookmark objects made each keystroke slow.
  const bookmarkUrls = useMemo(
    () => [...new Set(rawBookmarks.map((bookmark) => bookmark.url))].join("\n"),
    [rawBookmarks],
  );

  const { data: favicons = {}, mutate: mutateFavicons } = useCachedPromise(
    async (profile, isEnabled, currentPath, currentBrowserBundleId, currentUrls) => {
      if (!profile || !isEnabled || !currentUrls) {
        return {};
      }

      try {
        return await loadChromiumFavicons(currentPath, profile, currentBrowserBundleId, currentUrls.split("\n"));
      } catch (error) {
        console.error(`Could not load local favicons for ${currentBrowserBundleId}`, error);
        return {};
      }
    },
    [currentProfile, enabled, path, browserBundleId, bookmarkUrls],
  );

  const bookmarks = useMemo(
    () => rawBookmarks.map((bookmark) => ({ ...bookmark, favicon: favicons[bookmark.url] })),
    [favicons, rawBookmarks],
  );

  const mutate = useCallback(async () => {
    await Promise.all([mutateProfiles(), mutateBookmarkData(), mutateFavicons()]);
  }, [mutateBookmarkData, mutateFavicons, mutateProfiles]);

  const isLoading =
    isLoadingProfiles || isLoadingBookmarks || (enabled && currentProfile === "" && profiles.length > 0);

  useEffect(() => {
    if (!enabled) {
      lastKnownSourceSignatureRef.current = undefined;
      lastKnownFaviconSignatureRef.current = undefined;
      return;
    }

    let isActive = true;

    async function primeSignature() {
      const [sourceSignature, faviconSignature] = await Promise.all([
        getChromiumSourceSignature(path, currentProfile),
        getChromiumFaviconSignature(path, currentProfile),
      ]);

      if (isActive) {
        lastKnownSourceSignatureRef.current = sourceSignature;
        lastKnownFaviconSignatureRef.current = faviconSignature;
      }
    }

    void primeSignature();

    return () => {
      isActive = false;
    };
  }, [currentProfile, enabled, path]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let isActive = true;

    async function checkForUpdates() {
      if (!isActive || isLoading || isCheckingForChangesRef.current) {
        return;
      }

      isCheckingForChangesRef.current = true;

      try {
        const [nextSourceSignature, nextFaviconSignature] = await Promise.all([
          getChromiumSourceSignature(path, currentProfile),
          getChromiumFaviconSignature(path, currentProfile),
        ]);
        const previousSourceSignature = lastKnownSourceSignatureRef.current;
        const previousFaviconSignature = lastKnownFaviconSignatureRef.current;

        if (!previousSourceSignature || !previousFaviconSignature) {
          lastKnownSourceSignatureRef.current = nextSourceSignature;
          lastKnownFaviconSignatureRef.current = nextFaviconSignature;
          return;
        }

        const sourceChanged = nextSourceSignature !== previousSourceSignature;
        const faviconChanged = nextFaviconSignature !== previousFaviconSignature;

        lastKnownSourceSignatureRef.current = nextSourceSignature;
        lastKnownFaviconSignatureRef.current = nextFaviconSignature;

        if (sourceChanged) {
          await mutate();
        } else if (faviconChanged) {
          await mutateFavicons();
        }
      } finally {
        isCheckingForChangesRef.current = false;
      }
    }

    const timer = setInterval(() => {
      void checkForUpdates();
    }, 3000);

    return () => {
      isActive = false;
      clearInterval(timer);
    };
  }, [currentProfile, enabled, isLoading, mutate, mutateFavicons, path]);

  const folders = useMemo(() => {
    return (data?.folders ?? []).map((folder) => {
      return {
        ...folder,
        id: `${folder.id}-${browserBundleId}`,
        icon: browserIcon,
        browser: browserBundleId,
      };
    });
  }, [data, browserBundleId, browserIcon]);

  return {
    bookmarks,
    folders,
    isLoading,
    mutate,
    profiles: profiles || [],
    currentProfile,
    setCurrentProfile,
    error: enabled ? (profilesError ?? bookmarksError) : undefined,
  };
}
