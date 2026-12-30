import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  open,
  showToast,
} from "@raycast/api";
import { runAppleScript, useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";

import PermissionErrorScreen from "./components/PermissionErrorScreen";
import SelectBrowsers from "./components/SelectBrowsers";
import useArcBookmarks from "./hooks/useArcBookmarks";
import useArdiaBookmarks from "./hooks/useArdiaBookmarks";
import useAvailableBrowsers, { BROWSERS_BUNDLE_ID, BrowserApplication } from "./hooks/useAvailableBrowsers";
import useBraveBetaBookmarks from "./hooks/useBraveBetaBookmarks";
import useBraveBookmarks from "./hooks/useBraveBookmarks";
import useBraveNightlyBookmarks from "./hooks/useBraveNightlyBookmarks";
import useChatGPTAtlasBookmarks from "./hooks/useChatGPTAtlasBookmarks";
import useChromeBetaBookmarks from "./hooks/useChromeBetaBookmarks";
import useChromeBookmarks from "./hooks/useChromeBookmarks";
import useChromeDevBookmarks from "./hooks/useChromeDevBookmarks";
import useCometBookmarks from "./hooks/useCometBookmarks";
import useDiaBookmarks from "./hooks/useDiaBookmarks";
import useDuckDuckGoBookmarks from "./hooks/useDuckDuckGoBookmarks";
import useEdgeBookmarks from "./hooks/useEdgeBookmarks";
import useEdgeCanaryBookmarks from "./hooks/useEdgeCanaryBookmarks";
import useEdgeDevBookmarks from "./hooks/useEdgeDevBookmarks";
import useFirefoxBookmarks from "./hooks/useFirefoxBookmarks";
import useGhostBrowserBookmarks from "./hooks/useGhostBrowserBookmarks";
import useHeliumBookmarks from "./hooks/useHeliumBookmarks";
import useIslandBookmarks from "./hooks/useIslandBookmarks";
import useLibreWolfBookmarks from "./hooks/useLibreWolfBookmarks";
import useOrionBookmarks from "./hooks/useOrionBookmarks";
import useOrionRcBookmarks from "./hooks/useOrionRcBookmarks";
import usePrismaAccessBookmarks from "./hooks/usePrismaAccessBookmarks";
import useSafariBookmarks from "./hooks/useSafariBookmarks";
import useSearchBookmarks from "./hooks/useSearchBookmarks";
import useSidekickBookmarks from "./hooks/useSidekickBookmarks";
import useVivaldiBookmarks from "./hooks/useVivaldiBrowser";
import useVivaldiSnapshotBookmarks from "./hooks/useVivaldiSnapshotBrowser";
import useWhaleBookmarks from "./hooks/useWhaleBookmarks";
import useZenBookmarks from "./hooks/useZenBookmarks";
import {
  getChromiumCurrentTabAppleScript,
  getChromiumNewTabAppleScript,
  getChromiumNewWindowAppleScript,
  getSafariCurrentTabAppleScript,
  getSafariNewTabAppleScript,
  getSafariNewWindowAppleScript,
  runBrowserAutomation,
} from "./utils/browserOpening";
import { getInitialBrowserSelection } from "./utils/browsers";
// Note: frecency is intentionally misspelled: https://wiki.mozilla.org/User:Jesse/NewFrecency.
import { createBookmarkSearch, searchLiteralBookmarks } from "./utils/bookmarkSearch";
import { getBookmarkIcon } from "./utils/icons";
import { BookmarkFrecency, getBookmarkFrecency } from "./utils/frecency";
import { hasChromiumPermissionError, isFileAccessPermissionError } from "./utils/chromiumProfiles";

type Bookmark = {
  id: string;
  browser: string;
  title: string;
  url: string;
  folder: string;
  searchFolder?: string;
  domain: string;
  favicon?: string;
  bookmarkFrecency?: BookmarkFrecency;
};

type Folder = {
  id: string;
  icon: string;
  browser: string;
  title: string;
};

const LEGACY_WINDOWS_BROWSER_IDS: Record<string, string> = {
  chrome: BROWSERS_BUNDLE_ID.chrome,
  edge: BROWSERS_BUNDLE_ID.edge,
  brave: BROWSERS_BUNDLE_ID.brave,
};

const CHROMIUM_SCRIPTABLE_BROWSER_IDS = new Set<string>([
  BROWSERS_BUNDLE_ID.brave,
  BROWSERS_BUNDLE_ID.braveBeta,
  BROWSERS_BUNDLE_ID.braveNightly,
  BROWSERS_BUNDLE_ID.chrome,
  BROWSERS_BUNDLE_ID.chromeBeta,
  BROWSERS_BUNDLE_ID.chromeDev,
  BROWSERS_BUNDLE_ID.edge,
  BROWSERS_BUNDLE_ID.edgeCanary,
  BROWSERS_BUNDLE_ID.edgeDev,
  BROWSERS_BUNDLE_ID.vivaldi,
  BROWSERS_BUNDLE_ID.vivaldiSnapshot,
]);

const IS_MACOS = process.platform === "darwin";

const COPY_LINK_SHORTCUTS: Record<string, Keyboard.Shortcut> = {
  "cmd-c": {
    macOS: { modifiers: ["cmd"], key: "c" },
    Windows: { modifiers: ["ctrl"], key: "c" },
  },
  "cmd-opt-c": {
    macOS: { modifiers: ["cmd", "opt"], key: "c" },
    Windows: { modifiers: ["ctrl", "alt"], key: "c" },
  },
};

type BrowserOpenMode = "current-tab" | "new-tab" | "new-window";

function supportsBrowserAutomation(browserBundleId: string) {
  return (
    IS_MACOS && (browserBundleId === BROWSERS_BUNDLE_ID.safari || CHROMIUM_SCRIPTABLE_BROWSER_IDS.has(browserBundleId))
  );
}

function getBrowserAppleScript(browserBundleId: string, mode: BrowserOpenMode) {
  if (browserBundleId === BROWSERS_BUNDLE_ID.safari) {
    const scripts = {
      "current-tab": getSafariCurrentTabAppleScript,
      "new-tab": getSafariNewTabAppleScript,
      "new-window": getSafariNewWindowAppleScript,
    };
    return scripts[mode]();
  }

  if (CHROMIUM_SCRIPTABLE_BROWSER_IDS.has(browserBundleId)) {
    const scriptFactories = {
      "current-tab": getChromiumCurrentTabAppleScript,
      "new-tab": getChromiumNewTabAppleScript,
      "new-window": getChromiumNewWindowAppleScript,
    };
    return scriptFactories[mode](browserBundleId);
  }

  return undefined;
}

async function openWithBrowserAutomation(
  url: string,
  browserBundleId: string,
  mode: BrowserOpenMode,
  fallbackApplication: BrowserApplication | undefined,
) {
  const script = getBrowserAppleScript(browserBundleId, mode);
  if (!script) {
    throw new Error("This browser does not support the requested opening behavior");
  }

  await runBrowserAutomation(script, url, {
    closeWindow: closeMainWindow,
    runScript: runAppleScript,
    openFallback: () => open(url, fallbackApplication),
  });
}

function normalizeStoredBrowsers(browsers: string[]) {
  return browsers.map((browser) => LEGACY_WINDOWS_BROWSER_IDS[browser] ?? browser);
}

export default function Command() {
  const { data: availableBrowsers, isLoading: isLoadingAvailableBrowsers } = useAvailableBrowsers();
  const launchableBrowsers = availableBrowsers?.filter((browser) => browser.path) ?? [];
  const availableBrowserIdsKey = availableBrowsers?.map((browser) => browser.browserId).join("|") ?? "__pending__";

  const {
    showDomain,
    openBookmarkBrowser,
    replaceCurrentTab,
    copyLinkShortcut,
    searchStrictness,
    secondaryBrowser,
    faviconService,
  } = getPreferenceValues<Preferences>();

  const {
    data: storedBrowsers,
    isLoading: isLoadingBrowsers,
    mutate: mutateBrowsers,
  } = useCachedPromise(
    async (browserIdsKey: string) => {
      if (browserIdsKey === "__pending__" || !availableBrowsers) {
        return undefined;
      }

      const browsersItem = await LocalStorage.getItem("browsers");

      if (browsersItem) {
        const originalBrowsers = JSON.parse(browsersItem.toString()) as string[];
        const parsedBrowsers = normalizeStoredBrowsers(originalBrowsers);

        if (JSON.stringify(parsedBrowsers) !== JSON.stringify(originalBrowsers)) {
          await LocalStorage.setItem("browsers", JSON.stringify(parsedBrowsers));
        }

        return parsedBrowsers;
      }

      const initialBrowsers = await getInitialBrowserSelection(availableBrowsers);

      if (initialBrowsers.length > 0) {
        await LocalStorage.setItem("browsers", JSON.stringify(initialBrowsers));
      }

      return initialBrowsers;
    },
    [availableBrowserIdsKey],
  );

  async function setBrowsers(browsers: string[]) {
    await LocalStorage.setItem("browsers", JSON.stringify(browsers));
    mutateBrowsers();
  }

  const {
    data: storedFrecencies,
    isLoading: isLoadingFrecencies,
    mutate: mutateFrecencies,
  } = useCachedPromise(async () => {
    const frecenciesItem = await LocalStorage.getItem("frecencies");

    return frecenciesItem
      ? (JSON.parse(frecenciesItem.toString()) as Record<string, BookmarkFrecency | undefined>)
      : {};
  });

  const browsers = useMemo(() => storedBrowsers ?? [], [storedBrowsers]);
  const frecencies = useMemo(() => storedFrecencies ?? {}, [storedFrecencies]);

  const [query, setQuery] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState("");

  const hasArc = browsers.includes(BROWSERS_BUNDLE_ID.arc) ?? false;
  const hasArdia = browsers.includes(BROWSERS_BUNDLE_ID.ardia) ?? false;
  const hasBrave = browsers.includes(BROWSERS_BUNDLE_ID.brave) ?? false;
  const hasBraveBeta = browsers.includes(BROWSERS_BUNDLE_ID.braveBeta) ?? false;
  const hasBraveNightly = browsers.includes(BROWSERS_BUNDLE_ID.braveNightly) ?? false;
  const hasChatGPTAtlas = browsers.includes(BROWSERS_BUNDLE_ID.chatGPTAtlas) ?? false;
  const hasChrome = browsers.includes(BROWSERS_BUNDLE_ID.chrome) ?? false;
  const hasChromeBeta = browsers.includes(BROWSERS_BUNDLE_ID.chromeBeta) ?? false;
  const hasChromeDev = browsers.includes(BROWSERS_BUNDLE_ID.chromeDev) ?? false;
  const hasComet = browsers.includes(BROWSERS_BUNDLE_ID.comet) ?? false;
  const hasDia = browsers.includes(BROWSERS_BUNDLE_ID.dia) ?? false;
  const hasDuckDuckGo = browsers.includes(BROWSERS_BUNDLE_ID.duckDuckGo) ?? false;
  const hasEdge = browsers.includes(BROWSERS_BUNDLE_ID.edge) ?? false;
  const hasEdgeCanary = browsers.includes(BROWSERS_BUNDLE_ID.edgeCanary) ?? false;
  const hasEdgeDev = browsers.includes(BROWSERS_BUNDLE_ID.edgeDev) ?? false;
  const hasFirefox = browsers.includes(BROWSERS_BUNDLE_ID.firefox) ?? false;
  const hasFirefoxDev = browsers.includes(BROWSERS_BUNDLE_ID.firefoxDev) ?? false;
  const hasGhostBrowser = browsers.includes(BROWSERS_BUNDLE_ID.ghostBrowser) ?? false;
  const hasHelium = browsers.includes(BROWSERS_BUNDLE_ID.helium) ?? false;
  const hasIsland = browsers.includes(BROWSERS_BUNDLE_ID.island) ?? false;
  const hasLibreWolf = browsers.includes(BROWSERS_BUNDLE_ID.libreWolf) ?? false;
  const hasOrion = browsers.includes(BROWSERS_BUNDLE_ID.orion) ?? false;
  const hasOrionRc = browsers.includes(BROWSERS_BUNDLE_ID.orionRc) ?? false;
  const hasPrismaAccess = browsers.includes(BROWSERS_BUNDLE_ID.prismaAccess) ?? false;
  const hasSafari = browsers.includes(BROWSERS_BUNDLE_ID.safari) ?? false;
  const hasSearch = browsers.includes(BROWSERS_BUNDLE_ID.search) ?? false;
  const hasSidekick = browsers.includes(BROWSERS_BUNDLE_ID.sidekick) ?? false;
  const hasVivaldi = browsers.includes(BROWSERS_BUNDLE_ID.vivaldi) ?? false;
  const hasVivaldiSnapshot = browsers.includes(BROWSERS_BUNDLE_ID.vivaldiSnapshot) ?? false;
  const hasWhale = browsers.includes(BROWSERS_BUNDLE_ID.whale) ?? false;
  const hasZen = browsers.includes(BROWSERS_BUNDLE_ID.zen) ?? false;

  const arc = useArcBookmarks(hasArc);
  const ardia = useArdiaBookmarks(hasArdia);
  const brave = useBraveBookmarks(hasBrave);
  const braveBeta = useBraveBetaBookmarks(hasBraveBeta);
  const braveNightly = useBraveNightlyBookmarks(hasBraveNightly);
  const chatGPTAtlas = useChatGPTAtlasBookmarks(hasChatGPTAtlas);
  const chrome = useChromeBookmarks(hasChrome);
  const chromeBeta = useChromeBetaBookmarks(hasChromeBeta);
  const chromeDev = useChromeDevBookmarks(hasChromeDev);
  const comet = useCometBookmarks(hasComet);
  const dia = useDiaBookmarks(hasDia);
  const duckDuckGo = useDuckDuckGoBookmarks(hasDuckDuckGo);
  const edge = useEdgeBookmarks(hasEdge);
  const edgeCanary = useEdgeCanaryBookmarks(hasEdgeCanary);
  const edgeDev = useEdgeDevBookmarks(hasEdgeDev);
  const firefox = useFirefoxBookmarks(hasFirefox || hasFirefoxDev);
  const ghostBrowser = useGhostBrowserBookmarks(hasGhostBrowser);
  const helium = useHeliumBookmarks(hasHelium);
  const island = useIslandBookmarks(hasIsland);
  const libreWolf = useLibreWolfBookmarks(hasLibreWolf);
  const orion = useOrionBookmarks(hasOrion);
  const orionRc = useOrionRcBookmarks(hasOrionRc);
  const prismaAccess = usePrismaAccessBookmarks(hasPrismaAccess);
  const safari = useSafariBookmarks(hasSafari);
  const searchBrowser = useSearchBookmarks(hasSearch);
  const sidekick = useSidekickBookmarks(hasSidekick);
  const vivaldi = useVivaldiBookmarks(hasVivaldi);
  const vivaldiSnapshot = useVivaldiSnapshotBookmarks(hasVivaldiSnapshot);
  const whale = useWhaleBookmarks(hasWhale);
  const zen = useZenBookmarks(hasZen);

  const [bookmarks, setBookmarks] = useCachedState<Bookmark[]>("bookmarks", []);
  const [folders, setFolders] = useCachedState<Folder[]>("folders", []);

  useEffect(() => {
    const bookmarks = [
      ...arc.bookmarks,
      ...ardia.bookmarks,
      ...brave.bookmarks,
      ...braveBeta.bookmarks,
      ...braveNightly.bookmarks,
      ...chatGPTAtlas.bookmarks,
      ...chrome.bookmarks,
      ...chromeBeta.bookmarks,
      ...chromeDev.bookmarks,
      ...comet.bookmarks,
      ...dia.bookmarks,
      ...duckDuckGo.bookmarks,
      ...edge.bookmarks,
      ...edgeCanary.bookmarks,
      ...edgeDev.bookmarks,
      ...firefox.bookmarks,
      ...ghostBrowser.bookmarks,
      ...helium.bookmarks,
      ...island.bookmarks,
      ...libreWolf.bookmarks,
      ...orion.bookmarks,
      ...orionRc.bookmarks,
      ...prismaAccess.bookmarks,
      ...safari.bookmarks,
      ...searchBrowser.bookmarks,
      ...sidekick.bookmarks,
      ...vivaldi.bookmarks,
      ...vivaldiSnapshot.bookmarks,
      ...whale.bookmarks,
      ...zen.bookmarks,
    ]
      .map((item) => {
        let domain;
        try {
          domain = new URL(item.url).hostname;
        } catch {
          console.error(`Invalid URL: ${item.url}`);
          domain = "";
        }

        return { ...item, domain, bookmarkFrecency: frecencies[item.id] };
      })
      .sort((a, b) => {
        // If a has a frecency, but b doesn't, a should come first
        if (a.bookmarkFrecency && !b.bookmarkFrecency) {
          return -1;
        }

        // If b has a frecency, but a doesn't, b should come first
        if (!a.bookmarkFrecency && b.bookmarkFrecency) {
          return 1;
        }

        // If both frecencies are defined,put the one with the higher frecency first
        if (a.bookmarkFrecency && b.bookmarkFrecency) {
          return b.bookmarkFrecency.frecency - a.bookmarkFrecency.frecency;
        }

        // If both frecencies are undefined, sort by title
        return a.title?.localeCompare(b.title);
      });

    setBookmarks(bookmarks);
  }, [
    arc.bookmarks,
    ardia.bookmarks,
    brave.bookmarks,
    braveBeta.bookmarks,
    braveNightly.bookmarks,
    chatGPTAtlas.bookmarks,
    chrome.bookmarks,
    chromeBeta.bookmarks,
    chromeDev.bookmarks,
    comet.bookmarks,
    dia.bookmarks,
    duckDuckGo.bookmarks,
    edge.bookmarks,
    edgeCanary.bookmarks,
    edgeDev.bookmarks,
    firefox.bookmarks,
    ghostBrowser.bookmarks,
    helium.bookmarks,
    island.bookmarks,
    libreWolf.bookmarks,
    orion.bookmarks,
    orionRc.bookmarks,
    prismaAccess.bookmarks,
    safari.bookmarks,
    searchBrowser.bookmarks,
    sidekick.bookmarks,
    vivaldi.bookmarks,
    vivaldiSnapshot.bookmarks,
    whale.bookmarks,
    zen.bookmarks,
    frecencies,
    setBookmarks,
  ]);

  useEffect(() => {
    const folders = [
      ...arc.folders,
      ...ardia.folders,
      ...brave.folders,
      ...braveBeta.folders,
      ...braveNightly.folders,
      ...chatGPTAtlas.folders,
      ...chrome.folders,
      ...chromeBeta.folders,
      ...chromeDev.folders,
      ...comet.folders,
      ...dia.folders,
      ...duckDuckGo.folders,
      ...edge.folders,
      ...edgeCanary.folders,
      ...edgeDev.folders,
      ...firefox.folders,
      ...ghostBrowser.folders,
      ...helium.folders,
      ...island.folders,
      ...libreWolf.folders,
      ...orion.folders,
      ...orionRc.folders,
      ...prismaAccess.folders,
      ...safari.folders,
      ...searchBrowser.folders,
      ...sidekick.folders,
      ...vivaldi.folders,
      ...vivaldiSnapshot.folders,
      ...whale.folders,
      ...zen.folders,
    ];

    setFolders(folders);
  }, [
    arc.folders,
    ardia.folders,
    brave.folders,
    braveBeta.folders,
    braveNightly.folders,
    chatGPTAtlas.folders,
    chrome.folders,
    chromeBeta.folders,
    chromeDev.folders,
    comet.folders,
    dia.folders,
    duckDuckGo.folders,
    edge.folders,
    edgeCanary.folders,
    edgeDev.folders,
    firefox.folders,
    ghostBrowser.folders,
    helium.folders,
    island.folders,
    libreWolf.folders,
    orion.folders,
    orionRc.folders,
    prismaAccess.folders,
    safari.folders,
    searchBrowser.folders,
    sidekick.folders,
    vivaldi.folders,
    vivaldiSnapshot.folders,
    whale.folders,
    zen.folders,
    setFolders,
  ]);

  const folderBookmarks = useMemo(() => {
    return bookmarks.filter((item) => {
      if (selectedFolderId === "") {
        return true;
      }

      const folder = folders.find((folder) => folder.id === selectedFolderId);

      if (!folder) {
        return true;
      }

      return item.browser === folder.browser && item.folder.includes(folder.title);
    });
  }, [bookmarks, selectedFolderId, folders]);

  const fuse = useMemo(
    () => (searchStrictness === "literal" ? null : createBookmarkSearch(folderBookmarks, Number(searchStrictness))),
    [folderBookmarks, searchStrictness],
  );

  // Limit display to 100 bookmarks to avoid heap memory errors
  // Use custom filtering instead of native filtering
  const filteredBookmarks = useMemo(() => {
    if (query === "") {
      return folderBookmarks;
    }

    if (!fuse) {
      return searchLiteralBookmarks(folderBookmarks, query);
    }

    const searchResults = fuse.search(query);

    return searchResults
      .sort((a, b) => {
        // If a has a frecency, but b doesn't, a should come first
        if (a.item.bookmarkFrecency && !b.item.bookmarkFrecency) {
          return -1;
        }

        // If b has a frecency, but a doesn't, b should come first
        if (!a.item.bookmarkFrecency && b.item.bookmarkFrecency) {
          return 1;
        }

        // If both frecencies are defined,put the one with the higher frecency first
        if (a.item.bookmarkFrecency && b.item.bookmarkFrecency) {
          return b.item.bookmarkFrecency.frecency - a.item.bookmarkFrecency.frecency;
        }

        // If both frecencies are undefined, sort by their score
        return (a.score || 1) - (b.score || 1);
      })
      .map((result) => result.item);
  }, [folderBookmarks, fuse, query]);

  const filteredFolders = useMemo(() => {
    return folders.filter((item) => {
      if (!item.title) {
        return false;
      }

      return bookmarks.some((bookmark) => bookmark.browser === item.browser && bookmark.folder.includes(item.title));
    });
  }, [folders, bookmarks]);

  function mutateBookmarks() {
    if (hasArc) {
      arc.mutate();
    }
    if (hasArdia) {
      ardia.mutate();
    }
    if (hasBrave) {
      brave.mutate();
    }
    if (hasBraveBeta) {
      braveBeta.mutate();
    }
    if (hasBraveNightly) {
      braveNightly.mutate();
    }
    if (hasChatGPTAtlas) {
      chatGPTAtlas.mutate();
    }
    if (hasChrome) {
      chrome.mutate();
    }
    if (hasChromeBeta) {
      chromeBeta.mutate();
    }
    if (hasChromeDev) {
      chromeDev.mutate();
    }
    if (hasComet) {
      comet.mutate();
    }
    if (hasDia) {
      dia.mutate();
    }
    if (hasDuckDuckGo) {
      duckDuckGo.mutate();
    }
    if (hasEdge) {
      edge.mutate();
    }
    if (hasEdgeCanary) {
      edgeCanary.mutate();
    }
    if (hasEdgeDev) {
      edgeDev.mutate();
    }
    if (hasFirefox || hasFirefoxDev) {
      firefox.mutate();
    }
    if (hasGhostBrowser) {
      ghostBrowser.mutate();
    }
    if (hasHelium) {
      helium.mutate();
    }
    if (hasIsland) {
      island.mutate();
    }
    if (hasLibreWolf) {
      libreWolf.mutate();
    }
    if (hasOrion) {
      orion.mutate();
    }
    if (hasOrionRc) {
      orionRc.mutate();
    }
    if (hasPrismaAccess) {
      prismaAccess.mutate();
    }
    if (hasSafari) {
      safari.mutate();
    }
    if (hasSearch) {
      searchBrowser.mutate();
    }
    if (hasSidekick) {
      sidekick.mutate();
    }
    if (hasVivaldi) {
      vivaldi.mutate();
    }
    if (hasVivaldiSnapshot) {
      vivaldiSnapshot.mutate();
    }
    if (hasWhale) {
      whale.mutate();
    }
    if (hasZen) {
      zen.mutate();
    }
  }

  async function updateFrecency(item: { id: string; title: string; url: string; folder: string }) {
    const frecency = frecencies[item.id];

    await LocalStorage.setItem(
      "frecencies",
      JSON.stringify({
        ...frecencies,
        [item.id]: getBookmarkFrecency(frecency),
      }),
    );

    mutateFrecencies();
  }

  async function removeFrecency(item: { id: string; title: string; url: string; folder: string }) {
    try {
      delete frecencies[item.id];
      await LocalStorage.setItem("frecencies", JSON.stringify(frecencies));
      await showToast({ style: Toast.Style.Success, title: "Reset bookmark's ranking" });
      mutateFrecencies();
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Could not reset bookmark's ranking" });
    }
  }

  const chromiumPermissionError = hasChromiumPermissionError({
    ardia: ardia.error,
    brave: brave.error,
    braveBeta: braveBeta.error,
    braveNightly: braveNightly.error,
    chatGPTAtlas: chatGPTAtlas.error,
    chrome: chrome.error,
    chromeBeta: chromeBeta.error,
    chromeDev: chromeDev.error,
    comet: comet.error,
    dia: dia.error,
    edge: edge.error,
    edgeCanary: edgeCanary.error,
    edgeDev: edgeDev.error,
    ghostBrowser: ghostBrowser.error,
    helium: helium.error,
    island: island.error,
    prismaAccess: prismaAccess.error,
    sidekick: sidekick.error,
    vivaldi: vivaldi.error,
    vivaldiSnapshot: vivaldiSnapshot.error,
    whale: whale.error,
  });

  if (
    isFileAccessPermissionError(safari.error) ||
    isFileAccessPermissionError(duckDuckGo.error) ||
    isFileAccessPermissionError(orion.error) ||
    isFileAccessPermissionError(orionRc.error) ||
    chromiumPermissionError
  ) {
    return <PermissionErrorScreen browsers={browsers} onSelectBrowsers={setBrowsers} />;
  }

  // Get the browser Application from the browser ID to open the bookmark in its associated browser
  function browserBundleToApp(bundleId: string) {
    const app = availableBrowsers?.find((browser) => browser.browserId === bundleId);
    return app?.path ? app : undefined;
  }

  return (
    <List
      isLoading={
        isLoadingBrowsers ||
        isLoadingAvailableBrowsers ||
        isLoadingFrecencies ||
        arc.isLoading ||
        ardia.isLoading ||
        brave.isLoading ||
        braveBeta.isLoading ||
        braveNightly.isLoading ||
        chatGPTAtlas.isLoading ||
        chrome.isLoading ||
        chromeBeta.isLoading ||
        chromeDev.isLoading ||
        comet.isLoading ||
        dia.isLoading ||
        duckDuckGo.isLoading ||
        edge.isLoading ||
        edgeCanary.isLoading ||
        edgeDev.isLoading ||
        firefox.isLoading ||
        ghostBrowser.isLoading ||
        helium.isLoading ||
        island.isLoading ||
        libreWolf.isLoading ||
        orion.isLoading ||
        orionRc.isLoading ||
        prismaAccess.isLoading ||
        safari.isLoading ||
        searchBrowser.isLoading ||
        sidekick.isLoading ||
        vivaldi.isLoading ||
        vivaldiSnapshot.isLoading ||
        whale.isLoading ||
        zen.isLoading
      }
      searchBarPlaceholder="Search by title, domain name, or folder name"
      onSearchTextChange={setQuery}
      searchBarAccessory={
        <List.Dropdown tooltip="Folder" onChange={setSelectedFolderId}>
          <List.Dropdown.Item icon={Icon.Globe} title="All" value="" />

          {filteredFolders?.map((folder) => {
            const folderParts = folder.title.split("/");

            return (
              <List.Dropdown.Item
                key={folder.id}
                icon={folder.icon}
                title={folderParts[folderParts.length - 1]}
                value={folder.id}
              />
            );
          })}
        </List.Dropdown>
      }
    >
      {filteredBookmarks.slice(0, 100).map((item) => {
        const bookmarkBrowserApplication = browserBundleToApp(item.browser);

        return (
          <List.Item
            key={item.id}
            icon={getBookmarkIcon(item.url, item.favicon, faviconService?.trim())}
            title={item.title}
            subtitle={showDomain ? item.domain : ""}
            accessories={item.folder ? [{ icon: Icon.Folder, tag: item.folder }] : []}
            actions={
              <ActionPanel>
                {openBookmarkBrowser ? (
                  <Action
                    title="Open in Browser"
                    icon={Icon.Globe}
                    onAction={async () => {
                      if (replaceCurrentTab && supportsBrowserAutomation(item.browser)) {
                        await openWithBrowserAutomation(
                          item.url,
                          item.browser,
                          "current-tab",
                          bookmarkBrowserApplication,
                        );
                      } else {
                        await open(item.url, bookmarkBrowserApplication);
                      }
                      await updateFrecency(item);
                    }}
                  />
                ) : (
                  <Action
                    title="Open in Browser"
                    icon={Icon.Globe}
                    onAction={async () => {
                      await open(item.url);
                      await updateFrecency(item);
                    }}
                  />
                )}

                {/* Raycast only exposes Cmd+Enter for the alternate action directly after the primary action. */}
                {IS_MACOS && bookmarkBrowserApplication ? (
                  <Action
                    title="Open in New Browser Tab"
                    icon={Icon.NewDocument}
                    shortcut={{ modifiers: ["cmd"], key: "enter" }}
                    onAction={async () => {
                      if (supportsBrowserAutomation(item.browser)) {
                        await openWithBrowserAutomation(item.url, item.browser, "new-tab", bookmarkBrowserApplication);
                      } else {
                        await open(item.url, bookmarkBrowserApplication);
                      }
                      await updateFrecency(item);
                    }}
                  />
                ) : null}

                {IS_MACOS && bookmarkBrowserApplication && supportsBrowserAutomation(item.browser) ? (
                  <Action
                    title="Open in New Browser Window"
                    icon={Icon.AppWindow}
                    shortcut={{ modifiers: ["shift"], key: "enter" }}
                    onAction={async () => {
                      await openWithBrowserAutomation(item.url, item.browser, "new-window", bookmarkBrowserApplication);
                      await updateFrecency(item);
                    }}
                  />
                ) : null}

                <Action.CopyToClipboard
                  title="Copy Link"
                  content={item.url}
                  shortcut={COPY_LINK_SHORTCUTS[copyLinkShortcut] ?? COPY_LINK_SHORTCUTS["cmd-c"]}
                  onCopy={() => updateFrecency(item)}
                />

                {secondaryBrowser ? (
                  <Action
                    title={`Open in ${secondaryBrowser.name}`}
                    icon={{ fileIcon: secondaryBrowser.path }}
                    shortcut={{
                      macOS: { modifiers: ["opt"], key: "enter" },
                      Windows: { modifiers: ["alt"], key: "enter" },
                    }}
                    onAction={async () => {
                      await open(item.url, secondaryBrowser);
                      await updateFrecency(item);
                    }}
                  />
                ) : null}

                {launchableBrowsers.length > 1 ? (
                  <ActionPanel.Submenu
                    title="Open with…"
                    icon={Icon.Globe}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "enter" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "enter" },
                    }}
                  >
                    {launchableBrowsers.map((browser) => (
                      <Action
                        key={browser.browserId}
                        title={browser.name}
                        icon={{ fileIcon: browser.path }}
                        onAction={async () => {
                          await open(item.url, browser);
                          await updateFrecency(item);
                        }}
                      />
                    ))}
                  </ActionPanel.Submenu>
                ) : null}

                <Action title="Reset Ranking" icon={Icon.ArrowCounterClockwise} onAction={() => removeFrecency(item)} />

                <ActionPanel.Section>
                  {availableBrowsers && availableBrowsers.length > 1 ? (
                    <SelectBrowserAction browsers={browsers} setBrowsers={setBrowsers} />
                  ) : null}

                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.arc}
                    name="Arc"
                    icon="arc.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "a" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "a" },
                    }}
                    profiles={arc.profiles}
                    currentProfile={arc.currentProfile}
                    setCurrentProfile={arc.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.ardia}
                    name="Ardia"
                    icon="ardia.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "r" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                    }}
                    profiles={ardia.profiles}
                    currentProfile={ardia.currentProfile}
                    setCurrentProfile={ardia.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.brave}
                    name="Brave"
                    icon="brave.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "b" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "b" },
                    }}
                    profiles={brave.profiles}
                    currentProfile={brave.currentProfile}
                    setCurrentProfile={brave.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.braveBeta}
                    name="Brave Beta"
                    icon="brave-beta.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "b" },
                      Windows: { modifiers: ["alt", "shift"], key: "b" },
                    }}
                    profiles={braveBeta.profiles}
                    currentProfile={braveBeta.currentProfile}
                    setCurrentProfile={braveBeta.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.braveNightly}
                    name="Brave Nightly"
                    icon="brave-nightly.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "b" },
                      Windows: { modifiers: ["ctrl", "alt", "shift"], key: "b" },
                    }}
                    profiles={braveNightly.profiles}
                    currentProfile={braveNightly.currentProfile}
                    setCurrentProfile={braveNightly.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.chatGPTAtlas}
                    name="ChatGPT Atlas"
                    icon="chatgpt-atlas.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "g" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "g" },
                    }}
                    profiles={chatGPTAtlas.profiles}
                    currentProfile={chatGPTAtlas.currentProfile}
                    setCurrentProfile={chatGPTAtlas.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.chrome}
                    name="Chrome"
                    icon="chrome.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "c" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "c" },
                    }}
                    profiles={chrome.profiles}
                    currentProfile={chrome.currentProfile}
                    setCurrentProfile={chrome.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.chromeBeta}
                    name="Chrome Beta"
                    icon="chrome-beta.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "c" },
                      Windows: { modifiers: ["alt", "shift"], key: "c" },
                    }}
                    profiles={chromeBeta.profiles}
                    currentProfile={chromeBeta.currentProfile}
                    setCurrentProfile={chromeBeta.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.chromeDev}
                    name="Chrome Dev"
                    icon="chrome-dev.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "c" },
                      Windows: { modifiers: ["ctrl", "alt", "shift"], key: "c" },
                    }}
                    profiles={chromeDev.profiles}
                    currentProfile={chromeDev.currentProfile}
                    setCurrentProfile={chromeDev.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.comet}
                    name="Comet"
                    icon="comet.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "o" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "o" },
                    }}
                    profiles={comet.profiles}
                    currentProfile={comet.currentProfile}
                    setCurrentProfile={comet.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.dia}
                    name="Dia"
                    icon="dia.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "d" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                    }}
                    profiles={dia.profiles}
                    currentProfile={dia.currentProfile}
                    setCurrentProfile={dia.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.edge}
                    name="Edge"
                    icon="edge.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "e" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "e" },
                    }}
                    profiles={edge.profiles}
                    currentProfile={edge.currentProfile}
                    setCurrentProfile={edge.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.edgeCanary}
                    name="Edge Canary"
                    icon="edgeCanary.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "e" },
                      Windows: { modifiers: ["alt", "shift"], key: "e" },
                    }}
                    profiles={edgeCanary.profiles}
                    currentProfile={edgeCanary.currentProfile}
                    setCurrentProfile={edgeCanary.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.edgeDev}
                    name="Edge Dev"
                    icon="edgeDev.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "e" },
                      Windows: { modifiers: ["ctrl", "alt", "shift"], key: "e" },
                    }}
                    profiles={edgeDev.profiles}
                    currentProfile={edgeDev.currentProfile}
                    setCurrentProfile={edgeDev.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.firefox}
                    name="Firefox"
                    icon="firefox.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "f" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "f" },
                    }}
                    profiles={firefox.profiles}
                    currentProfile={firefox.currentProfile}
                    setCurrentProfile={firefox.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.firefoxDev}
                    name="Firefox Dev"
                    icon="firefoxDev.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "f" },
                      Windows: { modifiers: ["alt", "shift"], key: "f" },
                    }}
                    profiles={firefox.profiles}
                    currentProfile={firefox.currentProfile}
                    setCurrentProfile={firefox.setCurrentProfile}
                  />
                  {/* Note: Ghost Browser doesn't seem to have a profile feature - no profile switching submenu added for it. */}
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.helium}
                    name="Helium"
                    icon="helium.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "h" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "h" },
                    }}
                    profiles={helium.profiles}
                    currentProfile={helium.currentProfile}
                    setCurrentProfile={helium.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.island}
                    name="Island"
                    icon="island.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "i" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "i" },
                    }}
                    profiles={island.profiles}
                    currentProfile={island.currentProfile}
                    setCurrentProfile={island.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.libreWolf}
                    name="LibreWolf"
                    icon="LibreWolf.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "l" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "l" },
                    }}
                    profiles={libreWolf.profiles}
                    currentProfile={libreWolf.currentProfile}
                    setCurrentProfile={libreWolf.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.orion}
                    name="Orion"
                    icon="orion.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "k" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "k" },
                    }}
                    profiles={orion.profiles}
                    currentProfile={orion.currentProfile}
                    setCurrentProfile={orion.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.orionRc}
                    name="Orion RC"
                    icon="orion.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "opt", "shift"], key: "k" },
                      Windows: { modifiers: ["alt", "shift"], key: "k" },
                    }}
                    profiles={orionRc.profiles}
                    currentProfile={orionRc.currentProfile}
                    setCurrentProfile={orionRc.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.prismaAccess}
                    name="Prisma Access"
                    icon="prisma-access.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "p" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "p" },
                    }}
                    profiles={prismaAccess.profiles}
                    currentProfile={prismaAccess.currentProfile}
                    setCurrentProfile={prismaAccess.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.search}
                    name="Search"
                    icon="search.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "x" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "x" },
                    }}
                    profiles={searchBrowser.profiles}
                    currentProfile={searchBrowser.currentProfile}
                    setCurrentProfile={searchBrowser.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.vivaldi}
                    name="Vivaldi"
                    icon="vivaldi.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "v" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "v" },
                    }}
                    profiles={vivaldi.profiles}
                    currentProfile={vivaldi.currentProfile}
                    setCurrentProfile={vivaldi.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.vivaldiSnapshot}
                    name="Vivaldi Snapshot"
                    icon="vivaldi.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "v" },
                      Windows: { modifiers: ["alt", "shift"], key: "v" },
                    }}
                    profiles={vivaldiSnapshot.profiles}
                    currentProfile={vivaldiSnapshot.currentProfile}
                    setCurrentProfile={vivaldiSnapshot.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.whale}
                    name="Whale"
                    icon="whale.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "w" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "w" },
                    }}
                    profiles={whale.profiles}
                    currentProfile={whale.currentProfile}
                    setCurrentProfile={whale.setCurrentProfile}
                  />
                  <SelectProfileSubmenu
                    availableBrowsers={availableBrowsers}
                    bundleId={BROWSERS_BUNDLE_ID.zen}
                    name="Zen"
                    icon="zen.png"
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "z" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "z" },
                    }}
                    profiles={zen.profiles}
                    currentProfile={zen.currentProfile}
                    setCurrentProfile={zen.setCurrentProfile}
                  />
                </ActionPanel.Section>

                <ActionPanel.Section>
                  <Action.CreateQuicklink
                    title="Create Quicklink"
                    icon={Icon.Link}
                    quicklink={{
                      name: item.title,
                      link: item.url,
                    }}
                    shortcut={{
                      macOS: { modifiers: ["cmd"], key: "s" },
                      Windows: { modifiers: ["ctrl"], key: "s" },
                    }}
                  />
                </ActionPanel.Section>

                <ActionPanel.Section>
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={mutateBookmarks}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}

      <List.EmptyView
        title="You don't have any bookmarks"
        description="Press ⏎ to select the browsers you want to import bookmarks from."
        icon="empty-state.png"
        actions={
          <ActionPanel>
            <SelectBrowserAction browsers={browsers} setBrowsers={setBrowsers} />
          </ActionPanel>
        }
      />
    </List>
  );
}

type SelectBrowsersAction = {
  browsers: string[];
  setBrowsers: (browsers: string[]) => void;
  availableBrowsers?: string[];
};

function SelectBrowserAction({ browsers, setBrowsers }: SelectBrowsersAction) {
  return (
    <Action.Push
      title="Select Browsers"
      icon={Icon.CheckCircle}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "s" },
        Windows: { modifiers: ["ctrl", "shift"], key: "s" },
      }}
      target={<SelectBrowsers browsers={browsers} onSelect={setBrowsers} />}
    />
  );
}

type SelectProfileSubmenuProps = {
  bundleId: string;
  name: string;
  icon: string;
  shortcut: Keyboard.Shortcut;
  profiles: { path: string; name: string }[];
  currentProfile: string;
  setCurrentProfile: (path: string) => void;
  availableBrowsers?: BrowserApplication[];
};

function SelectProfileSubmenu({
  bundleId,
  name,
  icon,
  shortcut,
  profiles,
  currentProfile,
  setCurrentProfile,
  availableBrowsers,
}: SelectProfileSubmenuProps) {
  const hasBrowser = availableBrowsers?.map((browser) => browser.browserId as string).includes(bundleId);
  if (!hasBrowser || profiles.length <= 1) {
    return null;
  }

  return (
    <ActionPanel.Submenu title={`Select ${name} Profile`} icon={icon} shortcut={shortcut}>
      {profiles.map((profile) => {
        return (
          <Action
            autoFocus={profile.path === currentProfile}
            key={profile.name}
            title={profile.name}
            onAction={() => setCurrentProfile(profile.path)}
          />
        );
      })}
    </ActionPanel.Submenu>
  );
}
