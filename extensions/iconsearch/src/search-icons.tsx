import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Form,
  Icon,
  List,
  Toast,
  environment,
  getPreferenceValues,
  showInFinder,
  showToast,
} from "@raycast/api";
import {
  beginSignIn,
  getCachedAccess,
  getSessionToken,
  refreshAccess,
  reopenSignIn,
  resumeSignIn,
  signOut,
} from "./auth";
import { IconSearchApiError, formatSourceSet, searchIcons } from "./api";
import {
  API_BASE,
  FAVORITES_KEY,
  MAX_FAVORITE_ICONS,
  MAX_RECENT_ICONS,
  OUTPUT_FORMAT_LABELS,
  PAGE_SIZE,
  RECENT_KEY,
  SEARCH_STYLE_LABELS,
  SEARCHABLE_ICON_COUNT,
  STARTER_CACHE_KEY,
  STARTER_CACHE_TIME_KEY,
  STARTER_CACHE_TTL_MS,
} from "./constants";
import {
  createSnippet,
  customizeSvgMarkup,
  fetchSvgMarkup,
  getCustomizedSvgUrl,
  normalizeIconColor,
  normalizeIconSize,
} from "./snippets";
import { readIconList, readJson, writeJson } from "./storage";
import type {
  ExtensionAccess,
  IconCustomization,
  IconSearchIcon,
  OutputFormat,
  SearchStyle,
  SourceSetOption,
} from "./types";

type SessionState = {
  token: string;
  access?: ExtensionAccess;
};

type FileClipboardMode = "copy" | "paste";

type ResultsAction = { title: string; icon: Icon; onAction: () => void };

type ColorChoice = "currentColor" | "custom" | `#${string}`;

const DEFAULT_CUSTOMIZATION: IconCustomization = {
  size: 24,
  color: "currentColor",
};
const LIST_THUMBNAIL_CUSTOMIZATION: IconCustomization = {
  size: 32,
  color: "currentColor",
};
const LIST_PREVIEW_CUSTOMIZATION: IconCustomization = {
  size: 96,
  color: "currentColor",
};
const SIZE_OPTIONS = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256] as const;
const QUICK_SIZE_OPTIONS = [16, 24, 32, 48, 64, 96] as const;
const COLOR_OPTIONS: Array<{
  value: ColorChoice;
  title: string;
  icon?: { source: Icon; tintColor: string };
}> = [
  { value: "currentColor", title: "Original / Current Color" },
  {
    value: "#111827",
    title: "Ink",
    icon: { source: Icon.Circle, tintColor: "#111827" },
  },
  {
    value: "#2563EB",
    title: "Blue",
    icon: { source: Icon.Circle, tintColor: "#2563EB" },
  },
  {
    value: "#16A34A",
    title: "Green",
    icon: { source: Icon.Circle, tintColor: "#16A34A" },
  },
  {
    value: "#DC2626",
    title: "Red",
    icon: { source: Icon.Circle, tintColor: "#DC2626" },
  },
  {
    value: "#9333EA",
    title: "Purple",
    icon: { source: Icon.Circle, tintColor: "#9333EA" },
  },
  { value: "custom", title: "Custom Hex Color" },
];

const LOCAL_PREVIEW_LIBRARIES = new Set([
  "bootstrap-icons",
  "patternfly-icons",
]);
const BUILT_IN_STARTER_ICONS: IconSearchIcon[] = [
  createBuiltInStarterIcon({
    library: "lucide-icons",
    libraryName: "Lucide Icons",
    packageName: "lucide-react",
    prefix: "lucide",
    name: "home",
    displayName: "Home",
    reactImport: "import { Home } from 'lucide-react';",
    reactUsage: "<Home size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "lucide-icons",
    libraryName: "Lucide Icons",
    packageName: "lucide-react",
    prefix: "lucide",
    name: "search",
    displayName: "Search",
    reactImport: "import { Search } from 'lucide-react';",
    reactUsage: "<Search size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "lucide-icons",
    libraryName: "Lucide Icons",
    packageName: "lucide-react",
    prefix: "lucide",
    name: "settings",
    displayName: "Settings",
    reactImport: "import { Settings } from 'lucide-react';",
    reactUsage: "<Settings size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "heroicons",
    libraryName: "Heroicons",
    packageName: "@heroicons/react",
    prefix: "heroicons",
    name: "home",
    displayName: "Home",
    reactImport: "import { HomeIcon } from '@heroicons/react/24/outline';",
    reactUsage: '<HomeIcon className="size-6" />',
  }),
  createBuiltInStarterIcon({
    library: "heroicons",
    libraryName: "Heroicons",
    packageName: "@heroicons/react",
    prefix: "heroicons",
    name: "magnifying-glass",
    displayName: "Magnifying Glass",
    reactImport:
      "import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';",
    reactUsage: '<MagnifyingGlassIcon className="size-6" />',
  }),
  createBuiltInStarterIcon({
    library: "heroicons",
    libraryName: "Heroicons",
    packageName: "@heroicons/react",
    prefix: "heroicons",
    name: "cog-6-tooth",
    displayName: "Cog",
    reactImport: "import { Cog6ToothIcon } from '@heroicons/react/24/outline';",
    reactUsage: '<Cog6ToothIcon className="size-6" />',
  }),
  createBuiltInStarterIcon({
    library: "tabler-icons",
    libraryName: "Tabler Icons",
    packageName: "@tabler/icons-react",
    prefix: "tabler",
    name: "home",
    displayName: "Home",
    reactImport: "import { IconHome } from '@tabler/icons-react';",
    reactUsage: "<IconHome size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "tabler-icons",
    libraryName: "Tabler Icons",
    packageName: "@tabler/icons-react",
    prefix: "tabler",
    name: "search",
    displayName: "Search",
    reactImport: "import { IconSearch } from '@tabler/icons-react';",
    reactUsage: "<IconSearch size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "tabler-icons",
    libraryName: "Tabler Icons",
    packageName: "@tabler/icons-react",
    prefix: "tabler",
    name: "settings",
    displayName: "Settings",
    reactImport: "import { IconSettings } from '@tabler/icons-react';",
    reactUsage: "<IconSettings size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "phosphor-icons",
    libraryName: "Phosphor Icons",
    packageName: "@phosphor-icons/react",
    prefix: "ph",
    name: "house",
    displayName: "House",
    reactImport: "import { House } from '@phosphor-icons/react';",
    reactUsage: "<House size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "phosphor-icons",
    libraryName: "Phosphor Icons",
    packageName: "@phosphor-icons/react",
    prefix: "ph",
    name: "magnifying-glass",
    displayName: "Magnifying Glass",
    reactImport: "import { MagnifyingGlass } from '@phosphor-icons/react';",
    reactUsage: "<MagnifyingGlass size={24} />",
  }),
  createBuiltInStarterIcon({
    library: "phosphor-icons",
    libraryName: "Phosphor Icons",
    packageName: "@phosphor-icons/react",
    prefix: "ph",
    name: "gear",
    displayName: "Gear",
    reactImport: "import { Gear } from '@phosphor-icons/react';",
    reactUsage: "<Gear size={24} />",
  }),
];

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const defaultFormat = normalizeOutputFormat(preferences.defaultFormat);
  const initialStyle = normalizeSearchStyle(preferences.defaultStyle);
  const [session, setSession] = useState<SessionState>({ token: "" });
  const [query, setQuery] = useState("");
  const [library, setLibrary] = useState("all");
  const [style, setStyle] = useState<SearchStyle>(initialStyle);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>(defaultFormat);
  const [quickSize, setQuickSize] = useState(DEFAULT_CUSTOMIZATION.size);
  const [quickColor, setQuickColor] = useState(DEFAULT_CUSTOMIZATION.color);
  const [icons, setIcons] = useState<IconSearchIcon[]>([]);
  const [pagination, setPagination] = useState<{
    searchKey: string;
    page: number;
    totalPages: number;
    total: number;
  }>();
  const [sourceSets, setSourceSets] = useState<SourceSetOption[]>([]);
  const [recent, setRecent] = useState<IconSearchIcon[]>([]);
  const [favorites, setFavorites] = useState<IconSearchIcon[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const connectingRef = useRef(false);

  const classes = (preferences.tailwindClasses || "w-5 h-5").trim();
  const customization = useMemo<IconCustomization>(
    () => ({ size: quickSize, color: quickColor }),
    [quickColor, quickSize],
  );
  const searchKey = JSON.stringify([query.trim(), library, style]);
  const currentPage =
    pagination?.searchKey === searchKey ? pagination : undefined;
  const hasMore = Boolean(
    currentPage && currentPage.page < currentPage.totalPages,
  );
  const favoriteIds = useMemo(
    () => new Set(favorites.map((icon) => icon.id)),
    [favorites],
  );
  const showingStarterSections = Boolean(
    session.token && !query.trim() && library === "all",
  );
  const visibleIcons =
    currentPage || (!pagination && showingStarterSections) ? icons : [];

  const loadSession = useCallback(async () => {
    const [
      token,
      cachedAccess,
      storedRecent,
      storedFavorites,
      cachedStarter,
      starterCachedAt,
    ] = await Promise.all([
      getSessionToken(),
      getCachedAccess(),
      readIconList(RECENT_KEY),
      readIconList(FAVORITES_KEY),
      readIconList(STARTER_CACHE_KEY),
      readJson<number>(STARTER_CACHE_TIME_KEY, 0),
    ]);
    setSession({ token, access: cachedAccess });
    setRecent(storedRecent);
    setFavorites(storedFavorites);

    const hasFreshStarterCache =
      token &&
      initialStyle === "all" &&
      cachedStarter.length > 0 &&
      Date.now() - starterCachedAt < STARTER_CACHE_TTL_MS;
    const initialStarterIcons = hasFreshStarterCache
      ? cachedStarter
      : token
        ? BUILT_IN_STARTER_ICONS
        : [];
    if (initialStarterIcons.length > 0) {
      setIcons(mergeIcons([], initialStarterIcons));
    }
    setIsLoading(false);

    if (token) {
      void refreshAccess(token).then((nextSession) => {
        setSession((current) =>
          current.token === token ? nextSession : current,
        );
      });
    }
  }, [
    setFavorites,
    setIcons,
    setIsLoading,
    setRecent,
    setSession,
    initialStyle,
  ]);

  const connect = useCallback(async (resume = false) => {
    if (connectingRef.current) return;
    connectingRef.current = true;
    setIsConnecting(true);
    setError("");
    try {
      const nextSession = await (resume ? resumeSignIn() : beginSignIn());
      if (nextSession) setSession(nextSession);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not connect IconSearch.",
      );
    } finally {
      connectingRef.current = false;
      setIsConnecting(false);
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadSession()
        .then(async () => {
          if (!(await getSessionToken())) await connect(true);
        })
        .catch(() => {
          setIsLoading(false);
          setError(
            "Could not read the IconSearch session. Try connecting again.",
          );
        });
    }, 0);
    return () => clearTimeout(timeout);
  }, [connect, loadSession]);

  const loadPage = useCallback(
    async (nextPage: number, append: boolean) => {
      if (!session.token || (append && searchAbortRef.current)) return;
      if (query.trim().length === 1 && library === "all") {
        setIcons([]);
        setPagination(undefined);
        setIsLoading(false);
        setIsLoadingMore(false);
        setError("");
        return;
      }

      const requestId = ++requestRef.current;
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setIsLoading(!append);
      setIsLoadingMore(append);
      setError("");

      try {
        const result = await searchIcons({
          token: session.token,
          query,
          sourceSet: library,
          style,
          page: nextPage,
          signal: controller.signal,
        });

        if (controller.signal.aborted || requestId !== requestRef.current)
          return;
        setIcons((current) => mergeIcons(append ? current : [], result.icons));
        setPagination({
          searchKey,
          page: result.page,
          totalPages: result.totalPages,
          total: result.total,
        });
        if (result.sourceSets.length > 0) setSourceSets(result.sourceSets);
        if (!append && !query.trim() && library === "all" && style === "all") {
          void Promise.all([
            writeJson(STARTER_CACHE_KEY, result.icons),
            writeJson(STARTER_CACHE_TIME_KEY, Date.now()),
          ]);
        }
      } catch (searchError) {
        if (controller.signal.aborted) return;
        if (requestId !== requestRef.current) return;
        if (
          searchError instanceof IconSearchApiError &&
          searchError.status === 401
        ) {
          const checkedSession = await refreshAccess(session.token);
          if (controller.signal.aborted || requestId !== requestRef.current)
            return;
          if (!checkedSession.token) {
            setSession((current) =>
              current.token === session.token ? checkedSession : current,
            );
            setIcons([]);
            setPagination(undefined);
            setError(
              "Your IconSearch session expired. Connect again to continue.",
            );
            return;
          }
        }
        const message =
          searchError instanceof Error
            ? searchError.message
            : "Could not search IconSearch.";
        setError(message);
        if (append) {
          void showToast({
            style: Toast.Style.Failure,
            title: "Could not load more icons",
            message,
          });
        }
      } finally {
        if (requestId === requestRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
          searchAbortRef.current = null;
        }
      }
    },
    [
      library,
      query,
      searchKey,
      session.token,
      setError,
      setSourceSets,
      setIcons,
      setIsLoading,
      setIsLoadingMore,
      style,
    ],
  );

  useEffect(() => {
    if (!session.token) return;
    const isBroadPopularRequest = !query.trim() && library === "all";
    const delay = isBroadPopularRequest ? 0 : query.trim() ? 80 : 100;
    const timeout = setTimeout(() => {
      void loadPage(1, false);
    }, delay);
    return () => {
      clearTimeout(timeout);
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
    };
  }, [library, loadPage, query, session.token]);

  const disconnect = useCallback(async () => {
    searchAbortRef.current?.abort();
    await signOut();
    setSession({ token: "" });
    setIcons([]);
    setPagination(undefined);
  }, [setIcons, setSession]);

  const rememberIcon = useCallback(
    async (icon: IconSearchIcon) => {
      setRecent((current) => {
        const next = [
          icon,
          ...current.filter((item) => item.id !== icon.id),
        ].slice(0, MAX_RECENT_ICONS);
        void writeJson(RECENT_KEY, next);
        return next;
      });
    },
    [setRecent],
  );

  const toggleFavorite = useCallback(
    async (icon: IconSearchIcon) => {
      setFavorites((current) => {
        const isFavorite = current.some((item) => item.id === icon.id);
        const next = isFavorite
          ? current.filter((item) => item.id !== icon.id)
          : [icon, ...current.filter((item) => item.id !== icon.id)].slice(
              0,
              MAX_FAVORITE_ICONS,
            );
        void writeJson(FAVORITES_KEY, next);
        return next;
      });
    },
    [setFavorites],
  );

  const loadMore = () => {
    if (hasMore && currentPage && !isLoading && !isLoadingMore) {
      void loadPage(currentPage.page + 1, true);
    }
  };
  const resultsAction: ResultsAction | undefined =
    isLoading || isLoadingMore
      ? undefined
      : hasMore
        ? {
            title: error ? "Retry Loading More Icons" : "Load More Icons",
            icon: error ? Icon.ArrowClockwise : Icon.ArrowDown,
            onAction: loadMore,
          }
        : error && !currentPage
          ? {
              title: "Retry Search",
              icon: Icon.ArrowClockwise,
              onAction: () => void loadPage(1, false),
            }
          : undefined;

  const sharedActions = {
    classes,
    outputFormat,
    customization,
    rememberIcon,
    toggleFavorite,
    disconnect,
    resultsAction,
  };

  if (!session.token) {
    return (
      <List
        key="signed-out"
        navigationTitle="IconSearch"
        isLoading={isLoading || isConnecting}
        searchBarPlaceholder="Sign in or create a free IconSearch account"
        actions={<AuthActions connect={connect} isConnecting={isConnecting} />}
      >
        <List.EmptyView
          icon={Icon.PersonCircle}
          title={
            isConnecting
              ? "Waiting for account approval"
              : "Sign in or create an account"
          }
          description={
            error ||
            (isConnecting
              ? "Approve the connection in your browser. If you closed the tab, use Reopen Approval Link."
              : `Connect a free IconSearch account to search ${SEARCHABLE_ICON_COUNT.toLocaleString("en-US")} icons.`)
          }
          actions={
            <AuthActions connect={connect} isConnecting={isConnecting} />
          }
        />
      </List>
    );
  }

  return (
    <List
      key="signed-in"
      navigationTitle="IconSearch"
      isLoading={isLoading || isLoadingMore}
      isShowingDetail
      searchBarPlaceholder="Search icons, e.g. home, arrow, github"
      searchText={query}
      filtering={false}
      onSearchTextChange={setQuery}
      pagination={{
        hasMore: hasMore && !isLoading && !error,
        onLoadMore: loadMore,
        pageSize: PAGE_SIZE,
      }}
      searchBarAccessory={
        <FilterDropdown
          library={library}
          style={style}
          outputFormat={outputFormat}
          size={quickSize}
          color={quickColor}
          sourceSets={sourceSets}
          onLibraryChange={setLibrary}
          onStyleChange={setStyle}
          onOutputFormatChange={setOutputFormat}
          onSizeChange={setQuickSize}
          onColorChange={setQuickColor}
        />
      }
    >
      <List.EmptyView
        icon={error ? Icon.Warning : Icon.MagnifyingGlass}
        title={
          error
            ? "Search failed"
            : query.trim().length === 1
              ? "Keep typing"
              : "No icons found"
        }
        description={error || "Try another icon name, style, or icon set."}
        actions={
          <ActionPanel>
            <Action
              title="Retry Search"
              icon={Icon.ArrowClockwise}
              onAction={() => void loadPage(1, false)}
            />
            <Action
              title="Sign out"
              icon={Icon.PersonCircle}
              onAction={() => void disconnect()}
            />
          </ActionPanel>
        }
      />

      {showingStarterSections && favorites.length > 0 ? (
        <List.Section title="Favorites" subtitle={`${favorites.length} saved`}>
          {favorites.map((icon) => (
            <IconItem
              key={`favorite-${icon.id}`}
              itemId={`favorite:${icon.id}`}
              icon={icon}
              favorite={favoriteIds.has(icon.id)}
              {...sharedActions}
            />
          ))}
        </List.Section>
      ) : null}

      {showingStarterSections && recent.length > 0 ? (
        <List.Section title="Recently Used">
          {recent.map((icon) => (
            <IconItem
              key={`recent-${icon.id}`}
              itemId={`recent:${icon.id}`}
              icon={icon}
              favorite={favoriteIds.has(icon.id)}
              {...sharedActions}
            />
          ))}
        </List.Section>
      ) : null}

      <List.Section
        title={query.trim() || library !== "all" ? "Results" : "Popular"}
        subtitle={
          currentPage &&
          `${visibleIcons.length.toLocaleString()} of ${currentPage.total.toLocaleString()}`
        }
      >
        {visibleIcons.map((icon) => (
          <IconItem
            key={`result-${icon.id}`}
            itemId={`result:${icon.id}`}
            icon={icon}
            favorite={favoriteIds.has(icon.id)}
            {...sharedActions}
          />
        ))}
      </List.Section>
    </List>
  );
}

function AuthActions({
  connect,
  isConnecting,
}: {
  connect: () => Promise<void>;
  isConnecting: boolean;
}) {
  return (
    <ActionPanel>
      {isConnecting ? (
        <Action
          title="Reopen Approval Link"
          icon={Icon.ArrowClockwise}
          onAction={async () => {
            try {
              await reopenSignIn();
            } catch (error) {
              await showToast({
                style: Toast.Style.Failure,
                title: "Could not reopen approval link",
                message: error instanceof Error ? error.message : undefined,
              });
            }
          }}
        />
      ) : (
        <Action
          title="Sign in or Create Account"
          icon={Icon.Key}
          onAction={() => void connect()}
        />
      )}
      <Action.OpenInBrowser title="Open IconSearch" url={API_BASE} />
    </ActionPanel>
  );
}

function FilterDropdown({
  library,
  style,
  outputFormat,
  size,
  color,
  sourceSets,
  onLibraryChange,
  onStyleChange,
  onOutputFormatChange,
  onSizeChange,
  onColorChange,
}: {
  library: string;
  style: SearchStyle;
  outputFormat: OutputFormat;
  size: number;
  color: string;
  sourceSets: SourceSetOption[];
  onLibraryChange: (value: string) => void;
  onStyleChange: (value: SearchStyle) => void;
  onOutputFormatChange: (value: OutputFormat) => void;
  onSizeChange: (value: number) => void;
  onColorChange: (value: string) => void;
}) {
  const summaryValue = `summary:${library}:${style}:${outputFormat}:${size}:${color}`;

  const handleChange = (value: string) => {
    if (value.startsWith("summary:")) return;
    const [scope = "", ...rest] = value.split(":");
    const nextValue = rest.join(":");

    if (scope === "library") onLibraryChange(nextValue);
    if (scope === "style") onStyleChange(normalizeSearchStyle(nextValue));
    if (scope === "format")
      onOutputFormatChange(normalizeOutputFormat(nextValue));
    if (scope === "size") onSizeChange(normalizeIconSize(nextValue));
    if (scope === "color") onColorChange(normalizeIconColor(nextValue));
  };

  return (
    <List.Dropdown
      tooltip="Library, Style, Size, Color, and Output"
      value={summaryValue}
      onChange={handleChange}
    >
      <List.Dropdown.Item
        title={formatToolbarSummary(library, style, size, color)}
        value={summaryValue}
        icon={Icon.Filter}
      />

      <List.Dropdown.Section title="Icon Set">
        <List.Dropdown.Item
          title="All 229 Icon Sets"
          value="library:all"
          icon={activeIcon(library === "all")}
        />
        {sourceSets.map((set) => (
          <List.Dropdown.Item
            key={set.id}
            title={set.name}
            value={`library:${set.id}`}
            icon={activeIcon(library === set.id)}
          />
        ))}
      </List.Dropdown.Section>

      <List.Dropdown.Section title="Style">
        {Object.entries(SEARCH_STYLE_LABELS).map(([value, label]) => (
          <List.Dropdown.Item
            key={value}
            title={label}
            value={`style:${value}`}
            icon={activeIcon(style === value)}
          />
        ))}
      </List.Dropdown.Section>

      <List.Dropdown.Section title="Output">
        {Object.entries(OUTPUT_FORMAT_LABELS).map(([value, label]) => (
          <List.Dropdown.Item
            key={value}
            title={label}
            value={`format:${value}`}
            icon={activeIcon(outputFormat === value)}
          />
        ))}
      </List.Dropdown.Section>

      <List.Dropdown.Section title="Icon Size">
        {QUICK_SIZE_OPTIONS.map((option) => (
          <List.Dropdown.Item
            key={option}
            title={`${option} px`}
            value={`size:${option}`}
            icon={activeIcon(size === option)}
          />
        ))}
      </List.Dropdown.Section>

      <List.Dropdown.Section title="Icon Color">
        {COLOR_OPTIONS.filter((option) => option.value !== "custom").map(
          (option) => (
            <List.Dropdown.Item
              key={option.value}
              title={option.title}
              value={`color:${option.value}`}
              icon={color === option.value ? Icon.Checkmark : option.icon}
            />
          ),
        )}
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}

function IconItem({
  itemId,
  icon,
  outputFormat,
  classes,
  customization,
  favorite,
  rememberIcon,
  toggleFavorite,
  disconnect,
  resultsAction,
}: {
  itemId: string;
  icon: IconSearchIcon;
  outputFormat: OutputFormat;
  classes: string;
  customization: IconCustomization;
  favorite: boolean;
  rememberIcon: (icon: IconSearchIcon) => Promise<void>;
  toggleFavorite: (icon: IconSearchIcon) => Promise<void>;
  disconnect: () => Promise<void>;
  resultsAction?: ResultsAction;
}) {
  return (
    <List.Item
      id={itemId}
      title={icon.displayName}
      subtitle={icon.libraryName}
      keywords={[icon.name, icon.library, icon.libraryName, ...icon.tags]}
      icon={{
        source: getCustomizedPreviewUrl(icon, {
          ...LIST_THUMBNAIL_CUSTOMIZATION,
          color: customization.color,
        }),
        fallback: favorite ? Icon.Star : Icon.Circle,
      }}
      detail={
        <List.Item.Detail
          markdown={getListPreviewMarkdown(icon, customization)}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                title="Library"
                text={icon.libraryName}
              />
              {icon.license ? (
                <List.Item.Detail.Metadata.Label
                  title="License"
                  text={icon.license}
                />
              ) : null}
              <List.Item.Detail.Metadata.Label
                title="Commercial Use"
                text={
                  icon.commercialUseAllowed
                    ? "Allowed under license terms"
                    : "Review license terms"
                }
              />
              {!icon.exportAllowed && (
                <List.Item.Detail.Metadata.Label
                  title="Output"
                  text="Preview only"
                />
              )}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <IconActions
          icon={icon}
          outputFormat={outputFormat}
          classes={classes}
          favorite={favorite}
          customization={customization}
          rememberIcon={rememberIcon}
          toggleFavorite={toggleFavorite}
          disconnect={disconnect}
          resultsAction={resultsAction}
        />
      }
    />
  );
}

function IconActions({
  icon,
  outputFormat,
  classes,
  favorite,
  rememberIcon,
  toggleFavorite,
  disconnect,
  resultsAction,
  showPreviewAction = true,
  customization = DEFAULT_CUSTOMIZATION,
}: {
  icon: IconSearchIcon;
  outputFormat: OutputFormat;
  classes: string;
  favorite: boolean;
  rememberIcon: (icon: IconSearchIcon) => Promise<void>;
  toggleFavorite: (icon: IconSearchIcon) => Promise<void>;
  disconnect: () => Promise<void>;
  resultsAction?: ResultsAction;
  showPreviewAction?: boolean;
  customization?: IconCustomization;
}) {
  const defaultLabel = OUTPUT_FORMAT_LABELS[outputFormat];

  return (
    <ActionPanel title={icon.displayName}>
      <ActionPanel.Section>
        <Action.Push
          title="Customize and Use Icon"
          icon={Icon.Swatch}
          target={
            <IconCustomizer
              icon={icon}
              outputFormat={outputFormat}
              classes={classes}
              favorite={favorite}
              rememberIcon={rememberIcon}
              toggleFavorite={toggleFavorite}
              disconnect={disconnect}
              initialCustomization={customization}
            />
          }
        />
        {icon.exportAllowed ? (
          <>
            <Action
              title={`Copy ${defaultLabel}`}
              icon={Icon.Clipboard}
              onAction={() =>
                void runSnippetAction({
                  mode: "copy",
                  icon,
                  format: outputFormat,
                  classes,
                  customization,
                  rememberIcon,
                })
              }
            />
            <Action
              title={`Paste ${defaultLabel} into Frontmost App`}
              icon={Icon.TextCursor}
              onAction={() =>
                void runSnippetAction({
                  mode: "paste",
                  icon,
                  format: outputFormat,
                  classes,
                  customization,
                  rememberIcon,
                })
              }
            />
          </>
        ) : null}
        {showPreviewAction ? (
          <Action.Push
            title="Open Larger Preview"
            icon={Icon.Eye}
            target={
              <IconPreview
                icon={icon}
                outputFormat={outputFormat}
                classes={classes}
                favorite={favorite}
                rememberIcon={rememberIcon}
                toggleFavorite={toggleFavorite}
                disconnect={disconnect}
                customization={customization}
              />
            }
          />
        ) : null}
        <Action
          title={favorite ? "Remove Favorite" : "Save Favorite"}
          icon={favorite ? Icon.StarDisabled : Icon.Star}
          onAction={() => void toggleFavorite(icon)}
        />
      </ActionPanel.Section>

      {resultsAction && (
        <ActionPanel.Section title="Search Results">
          <Action {...resultsAction} />
        </ActionPanel.Section>
      )}

      <ActionPanel.Section title="IconSearch Account">
        <Action.OpenInBrowser
          title="Open IconSearch Account"
          icon={Icon.Person}
          url={`${API_BASE}/account`}
        />
        <Action
          title="Sign out of IconSearch"
          icon={Icon.Logout}
          onAction={() => void disconnect()}
        />
      </ActionPanel.Section>

      {icon.exportAllowed ? (
        <ActionPanel.Section title="File">
          <Action
            title="Copy SVG File"
            icon={Icon.Document}
            onAction={() =>
              void runSvgFileAction({
                mode: "copy",
                icon,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Paste SVG File into Frontmost App"
            icon={Icon.Download}
            onAction={() =>
              void runSvgFileAction({
                mode: "paste",
                icon,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Export SVG for Drag and Drop"
            icon={Icon.Folder}
            onAction={() =>
              void exportSvgForDrag({
                icon,
                customization,
                rememberIcon,
              })
            }
          />
        </ActionPanel.Section>
      ) : null}

      {icon.exportAllowed ? (
        <ActionPanel.Section title="Copy As">
          <Action
            title="Copy React"
            icon={Icon.Code}
            onAction={() =>
              void runSnippetAction({
                mode: "copy",
                icon,
                format: "react",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Copy Raw SVG"
            icon={Icon.Document}
            onAction={() =>
              void runSnippetAction({
                mode: "copy",
                icon,
                format: "svg",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Copy Tailwind Mask"
            icon={Icon.Swatch}
            onAction={() =>
              void runSnippetAction({
                mode: "copy",
                icon,
                format: "tailwind",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Copy Vue"
            icon={Icon.Code}
            onAction={() =>
              void runSnippetAction({
                mode: "copy",
                icon,
                format: "vue",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Copy Svelte"
            icon={Icon.Code}
            onAction={() =>
              void runSnippetAction({
                mode: "copy",
                icon,
                format: "svelte",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
        </ActionPanel.Section>
      ) : null}

      {icon.exportAllowed ? (
        <ActionPanel.Section title="Paste As">
          <Action
            title="Paste React"
            icon={Icon.TextCursor}
            onAction={() =>
              void runSnippetAction({
                mode: "paste",
                icon,
                format: "react",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Paste Raw SVG"
            icon={Icon.TextCursor}
            onAction={() =>
              void runSnippetAction({
                mode: "paste",
                icon,
                format: "svg",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
          <Action
            title="Paste Tailwind Mask"
            icon={Icon.TextCursor}
            onAction={() =>
              void runSnippetAction({
                mode: "paste",
                icon,
                format: "tailwind",
                classes,
                customization,
                rememberIcon,
              })
            }
          />
        </ActionPanel.Section>
      ) : null}

      <ActionPanel.Section title="Links">
        {icon.exportAllowed ? (
          <Action.CopyToClipboard
            title="Copy SVG URL"
            icon={Icon.Link}
            content={`${getBestPreviewUrl(icon)}\n\nLicense notice: ${icon.licenseNotice}`}
            onCopy={() => void rememberIcon(icon)}
          />
        ) : null}
        <Action.CopyToClipboard
          title="Copy License Notice"
          icon={Icon.Document}
          content={icon.licenseNotice}
        />
        <Action.OpenInBrowser
          title="Open Upstream Source"
          url={icon.sourceUrl || getBestPreviewUrl(icon)}
        />
        {icon.licenseUrl ? (
          <Action.OpenInBrowser title="Open License" url={icon.licenseUrl} />
        ) : null}
        <Action.OpenInBrowser title="Open IconSearch" url={API_BASE} />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

async function runSnippetAction({
  mode,
  icon,
  format,
  classes,
  customization,
  rememberIcon,
}: {
  mode: "copy" | "paste";
  icon: IconSearchIcon;
  format: OutputFormat;
  classes: string;
  customization: IconCustomization;
  rememberIcon: (icon: IconSearchIcon) => Promise<void>;
}) {
  if (!icon.exportAllowed) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Output unavailable for this icon set",
      message: icon.usageRequirements,
    });
    return;
  }
  const formatLabel = OUTPUT_FORMAT_LABELS[format];
  const toast = await showToast({
    style: Toast.Style.Animated,
    title:
      mode === "copy" ? `Copying ${formatLabel}` : `Pasting ${formatLabel}`,
    message: `${icon.displayName} - ${customization.size}px`,
  });

  try {
    const snippet = await createSnippet(icon, format, classes, customization);
    if (mode === "copy") await Clipboard.copy(snippet);
    else await Clipboard.paste(snippet);
    await rememberIcon(icon);

    toast.style = Toast.Style.Success;
    toast.title = mode === "copy" ? "Copied icon" : "Pasted icon";
    toast.message = `${icon.displayName} as ${formatLabel}`;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Icon action failed";
    toast.message =
      error instanceof Error ? error.message : "Could not use this icon.";
  }
}

async function runSvgFileAction({
  mode,
  icon,
  customization,
  rememberIcon,
}: {
  mode: FileClipboardMode;
  icon: IconSearchIcon;
  customization: IconCustomization;
  rememberIcon: (icon: IconSearchIcon) => Promise<void>;
}) {
  if (!icon.exportAllowed) {
    await showToast({
      style: Toast.Style.Failure,
      title: "SVG export unavailable for this icon set",
      message: icon.usageRequirements,
    });
    return;
  }
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: mode === "copy" ? "Copying SVG file" : "Pasting SVG file",
    message: `${icon.displayName} - ${customization.size}px`,
  });

  try {
    const filePath = await writeSvgFile(icon, customization);
    if (mode === "copy") await Clipboard.copy({ file: filePath });
    else await Clipboard.paste({ file: filePath });
    await rememberIcon(icon);

    toast.style = Toast.Style.Success;
    toast.title = mode === "copy" ? "Copied SVG file" : "Pasted SVG file";
    toast.message = icon.displayName;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "SVG file action failed";
    toast.message =
      error instanceof Error
        ? error.message
        : "Could not prepare this SVG file.";
  }
}

async function exportSvgForDrag({
  icon,
  customization,
  rememberIcon,
}: {
  icon: IconSearchIcon;
  customization: IconCustomization;
  rememberIcon: (icon: IconSearchIcon) => Promise<void>;
}) {
  if (!icon.exportAllowed) {
    await showToast({
      style: Toast.Style.Failure,
      title: "SVG export unavailable for this icon set",
      message: icon.usageRequirements,
    });
    return;
  }
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Exporting SVG",
    message: `${icon.displayName} - ${customization.size}px`,
  });

  try {
    const filePath = await writeSvgFile(icon, customization);
    await rememberIcon(icon);
    await showInFinder(filePath);
    toast.style = Toast.Style.Success;
    toast.title = "SVG ready to drag";
    toast.message = "Drag the revealed file into your design app.";
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "SVG export failed";
    toast.message =
      error instanceof Error ? error.message : "Could not export this SVG.";
  }
}

function IconCustomizer({
  icon,
  outputFormat,
  classes,
  favorite,
  rememberIcon,
  toggleFavorite,
  disconnect,
  initialCustomization,
}: {
  icon: IconSearchIcon;
  outputFormat: OutputFormat;
  classes: string;
  favorite: boolean;
  rememberIcon: (icon: IconSearchIcon) => Promise<void>;
  toggleFavorite: (icon: IconSearchIcon) => Promise<void>;
  disconnect: () => Promise<void>;
  initialCustomization: IconCustomization;
}) {
  const initialSize = String(normalizeIconSize(initialCustomization.size));
  const initialColor = normalizeIconColor(initialCustomization.color);
  const [sizeChoice, setSizeChoice] = useState(
    SIZE_OPTIONS.includes(Number(initialSize) as (typeof SIZE_OPTIONS)[number])
      ? initialSize
      : "custom",
  );
  const [customSize, setCustomSize] = useState(initialSize);
  const [colorChoice, setColorChoice] = useState<ColorChoice>(
    COLOR_OPTIONS.some((option) => option.value === initialColor)
      ? (initialColor as ColorChoice)
      : "custom",
  );
  const [customColor, setCustomColor] = useState(
    initialColor === "currentColor" ? "#2563EB" : initialColor,
  );
  const [format, setFormat] = useState(outputFormat);

  const sizeValue = sizeChoice === "custom" ? customSize : sizeChoice;
  const colorValue = colorChoice === "custom" ? customColor : colorChoice;
  const sizeNumber = Number.parseInt(sizeValue, 10);
  const sizeError =
    sizeChoice === "custom" &&
    (!Number.isFinite(sizeNumber) || sizeNumber < 8 || sizeNumber > 512)
      ? "Enter a size from 8 to 512 pixels."
      : undefined;
  const colorError =
    colorChoice === "custom" && !/^#[0-9a-f]{6}$/i.test(customColor.trim())
      ? "Use a six-digit hex color such as #2563EB."
      : undefined;
  const customization: IconCustomization = {
    size: normalizeIconSize(sizeValue),
    color: normalizeIconColor(colorValue),
  };

  const runWhenValid = (action: () => void) => {
    if (!sizeError && !colorError) {
      action();
      return;
    }
    void showToast({
      style: Toast.Style.Failure,
      title: "Check customization values",
      message: sizeError || colorError,
    });
  };

  return (
    <Form
      navigationTitle={`Customize ${icon.displayName}`}
      actions={
        <ActionPanel>
          {icon.exportAllowed ? (
            <>
              <Action
                title={`Copy Customized ${OUTPUT_FORMAT_LABELS[format]}`}
                icon={Icon.Clipboard}
                onAction={() =>
                  runWhenValid(() => {
                    void runSnippetAction({
                      mode: "copy",
                      icon,
                      format,
                      classes,
                      customization,
                      rememberIcon,
                    });
                  })
                }
              />
              <Action
                title={`Paste Customized ${OUTPUT_FORMAT_LABELS[format]} into Frontmost App`}
                icon={Icon.TextCursor}
                onAction={() =>
                  runWhenValid(() => {
                    void runSnippetAction({
                      mode: "paste",
                      icon,
                      format,
                      classes,
                      customization,
                      rememberIcon,
                    });
                  })
                }
              />
            </>
          ) : null}
          <Action.Push
            title="Preview Customized Icon"
            icon={Icon.Eye}
            target={
              <IconPreview
                icon={icon}
                outputFormat={format}
                classes={classes}
                favorite={favorite}
                rememberIcon={rememberIcon}
                toggleFavorite={toggleFavorite}
                disconnect={disconnect}
                customization={customization}
              />
            }
          />
          {icon.exportAllowed ? (
            <ActionPanel.Section title="SVG File">
              <Action
                title="Copy Customized SVG File"
                icon={Icon.Document}
                onAction={() =>
                  runWhenValid(() => {
                    void runSvgFileAction({
                      mode: "copy",
                      icon,
                      customization,
                      rememberIcon,
                    });
                  })
                }
              />
              <Action
                title="Export Customized SVG for Drag and Drop"
                icon={Icon.Folder}
                onAction={() =>
                  runWhenValid(() => {
                    void exportSvgForDrag({
                      icon,
                      customization,
                      rememberIcon,
                    });
                  })
                }
              />
            </ActionPanel.Section>
          ) : null}
          <Action
            title={favorite ? "Remove Favorite" : "Save Favorite"}
            icon={favorite ? Icon.StarDisabled : Icon.Star}
            onAction={() => void toggleFavorite(icon)}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={icon.displayName}
        text={`${icon.libraryName} - ${icon.usageRequirements}`}
      />
      {!icon.exportAllowed ? (
        <Form.Description
          title="Preview only"
          text="The upstream license prohibits redistributing original or modified icons, so copy and export actions are unavailable for this set."
        />
      ) : null}
      <Form.Dropdown
        id="size"
        title="Size"
        value={sizeChoice}
        onChange={setSizeChoice}
      >
        {SIZE_OPTIONS.map((size) => (
          <Form.Dropdown.Item
            key={size}
            value={String(size)}
            title={`${size} px`}
          />
        ))}
        <Form.Dropdown.Item value="custom" title="Custom Size" />
      </Form.Dropdown>
      {sizeChoice === "custom" ? (
        <Form.TextField
          id="customSize"
          title="Custom Size"
          placeholder="48"
          value={customSize}
          error={sizeError}
          onChange={setCustomSize}
        />
      ) : null}
      <Form.Dropdown
        id="color"
        title="Color"
        value={colorChoice}
        onChange={(value) => setColorChoice(value as ColorChoice)}
      >
        {COLOR_OPTIONS.map((option) => (
          <Form.Dropdown.Item
            key={option.value}
            value={option.value}
            title={option.title}
            icon={option.icon}
          />
        ))}
      </Form.Dropdown>
      {colorChoice === "custom" ? (
        <Form.TextField
          id="customColor"
          title="Custom Color"
          placeholder="#2563EB"
          value={customColor}
          error={colorError}
          onChange={setCustomColor}
        />
      ) : null}
      <Form.Dropdown
        id="format"
        title="Output"
        value={format}
        onChange={(value) => setFormat(normalizeOutputFormat(value))}
      >
        {Object.entries(OUTPUT_FORMAT_LABELS).map(([value, label]) => (
          <Form.Dropdown.Item key={value} value={value} title={label} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.Description
        title="Selection"
        text={`${customization.size} px - ${formatColorLabel(customization.color)} - ${OUTPUT_FORMAT_LABELS[format]}`}
      />
    </Form>
  );
}

function IconPreview({
  icon,
  outputFormat,
  classes,
  favorite,
  rememberIcon,
  toggleFavorite,
  disconnect,
  customization = DEFAULT_CUSTOMIZATION,
}: {
  icon: IconSearchIcon;
  outputFormat: OutputFormat;
  classes: string;
  favorite: boolean;
  rememberIcon: (icon: IconSearchIcon) => Promise<void>;
  toggleFavorite: (icon: IconSearchIcon) => Promise<void>;
  disconnect: () => Promise<void>;
  customization?: IconCustomization;
}) {
  return (
    <Detail
      navigationTitle={icon.displayName}
      markdown={getPreviewMarkdown(icon, customization)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Search Name" text={icon.name} />
          <Detail.Metadata.Label title="Library" text={icon.libraryName} />
          {icon.npmPackage ? (
            <Detail.Metadata.Label title="Package" text={icon.npmPackage} />
          ) : null}
          {icon.license ? (
            <Detail.Metadata.Label title="License" text={icon.license} />
          ) : null}
          <Detail.Metadata.Label
            title="Commercial Use"
            text={
              icon.commercialUseAllowed
                ? "Allowed under license terms"
                : "Non-commercial only"
            }
          />
          <Detail.Metadata.Label
            title="Output"
            text={
              icon.exportAllowed ? "Includes license notice" : "Preview only"
            }
          />
          {icon.authorName ? (
            <Detail.Metadata.Label title="Author" text={icon.authorName} />
          ) : null}
          <Detail.Metadata.Label
            title="Selected Output"
            text={OUTPUT_FORMAT_LABELS[outputFormat]}
          />
          <Detail.Metadata.Label
            title="Size"
            text={`${customization.size} px`}
          />
          <Detail.Metadata.Label
            title="Color"
            text={formatColorLabel(customization.color)}
          />
          <Detail.Metadata.Link
            title="Source"
            text="Open upstream source"
            target={icon.sourceUrl || getBestPreviewUrl(icon)}
          />
          {icon.licenseUrl ? (
            <Detail.Metadata.Link
              title="License Link"
              text="View license"
              target={icon.licenseUrl}
            />
          ) : null}
        </Detail.Metadata>
      }
      actions={
        <IconActions
          icon={icon}
          outputFormat={outputFormat}
          classes={classes}
          favorite={favorite}
          rememberIcon={rememberIcon}
          toggleFavorite={toggleFavorite}
          disconnect={disconnect}
          showPreviewAction={false}
          customization={customization}
        />
      }
    />
  );
}

async function writeSvgFile(
  icon: IconSearchIcon,
  customization: IconCustomization,
): Promise<string> {
  const sourceSvg = await fetchSvgMarkup({
    ...icon,
    svgUrl: getBestPreviewUrl(icon),
    previewUrls: getOrderedPreviewUrls(icon),
  });
  const svg = customizeSvgMarkup(sourceSvg, icon, customization);
  const directory = join(environment.supportPath, "svg-files");
  await mkdir(directory, { recursive: true });

  const fileName = `${sanitizeFileName(icon.library)}-${sanitizeFileName(icon.name)}-${customization.size}px.svg`;
  const filePath = join(directory, fileName);
  await writeFile(filePath, svg, "utf8");
  return filePath;
}

function createBuiltInStarterIcon({
  library,
  libraryName,
  packageName,
  prefix,
  name,
  displayName,
  reactImport,
  reactUsage,
}: {
  library: string;
  libraryName: string;
  packageName: string;
  prefix: string;
  name: string;
  displayName: string;
  reactImport: string;
  reactUsage: string;
}): IconSearchIcon {
  const svgUrl = `${API_BASE}/api/svg/${encodeURIComponent(library)}/${encodeURIComponent(name)}`;
  const source = {
    lucide: {
      author: "Lucide Contributors",
      url: "https://github.com/lucide-icons/lucide",
      license: "ISC",
      licenseUrl: "https://github.com/lucide-icons/lucide/blob/main/LICENSE",
    },
    heroicons: {
      author: "Tailwind Labs",
      url: "https://github.com/tailwindlabs/heroicons",
      license: "MIT",
      licenseUrl:
        "https://github.com/tailwindlabs/heroicons/blob/master/LICENSE",
    },
    tabler: {
      author: "Pawel Kuna",
      url: "https://github.com/tabler/tabler-icons",
      license: "MIT",
      licenseUrl: "https://github.com/tabler/tabler-icons/blob/main/LICENSE",
    },
    ph: {
      author: "Phosphor Icons",
      url: "https://github.com/phosphor-icons/core",
      license: "MIT",
      licenseUrl: "https://github.com/phosphor-icons/core/blob/main/LICENSE",
    },
  }[prefix] || {
    author: `${libraryName} contributors`,
    url: API_BASE,
    license: "Unknown",
    licenseUrl: `${API_BASE}/licenses`,
  };
  const usageRequirements =
    "Keep the upstream copyright and license notice with redistributed copies.";
  const licenseNotice = `${libraryName} by ${source.author}. License: ${source.license}. ${usageRequirements} Source: ${source.url} License terms: ${source.licenseUrl}`;

  return {
    id: `starter:${library}:${name}`,
    name,
    displayName,
    library,
    libraryName,
    npmPackage: packageName,
    license: source.license,
    licenseUrl: source.licenseUrl,
    sourceSetId: prefix,
    authorName: source.author,
    authorUrl: source.url,
    licenseNotice,
    usageRequirements,
    commercialUseAllowed: true,
    exportAllowed: true,
    sourceUrl: source.url,
    svgUrl,
    previewUrls: [svgUrl],
    reactImport,
    reactUsage,
    tags: ["popular"],
  };
}

function getListPreviewMarkdown(
  icon: IconSearchIcon,
  customization: IconCustomization,
): string {
  const preview = new URL(
    getCustomizedPreviewUrl(icon, {
      ...LIST_PREVIEW_CUSTOMIZATION,
      color: customization.color,
    }),
  );
  const displaySize = String(LIST_PREVIEW_CUSTOMIZATION.size);
  preview.searchParams.set("raycast-width", displaySize);
  preview.searchParams.set("raycast-height", displaySize);
  const title = escapeMarkdown(icon.displayName);
  return `**${title}**\n\n![${title}](${preview})`;
}

function getPreviewMarkdown(
  icon: IconSearchIcon,
  customization: IconCustomization,
): string {
  const previewUrl = getCustomizedPreviewUrl(icon, customization);
  const lines = [
    `# ${escapeMarkdown(icon.displayName)}`,
    "",
    `![${escapeMarkdown(icon.displayName)}](${previewUrl})`,
    "",
    `\`${escapeBackticks(icon.name)}\``,
    "",
    `${escapeMarkdown(icon.libraryName)} - ${escapeMarkdown(icon.usageRequirements)}`,
  ];

  if (icon.reactUsage) {
    lines.push("", "```tsx", icon.reactUsage, "```");
  }

  return lines.join("\n");
}

function getBestPreviewUrl(icon: IconSearchIcon): string {
  return getOrderedPreviewUrls(icon)[0] || icon.svgUrl;
}

function getOrderedPreviewUrls(icon: IconSearchIcon): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const add = (value: string) => {
    if (!value || seen.has(value)) return;
    seen.add(value);
    urls.push(value);
  };

  add(getLocalPreviewUrl(icon.library, icon.name));
  icon.previewUrls.forEach(add);
  add(icon.svgUrl);
  return urls;
}

function getLocalPreviewUrl(library: string, name: string): string {
  if (!LOCAL_PREVIEW_LIBRARIES.has(library)) return "";
  const normalizedName = name
    .replace(/\.svg$/i, "")
    .replace(/_/g, "-")
    .trim();
  if (!normalizedName) return "";
  return `${API_BASE}/api/icon-preview/${encodeURIComponent(library)}/${encodeURIComponent(normalizedName)}?v=named-library-preview-v3`;
}

function getCustomizedPreviewUrl(
  icon: IconSearchIcon,
  customization: IconCustomization,
): string {
  const color =
    customization.color === "currentColor"
      ? environment.appearance === "dark"
        ? "#F4F4F5"
        : "#111827"
      : customization.color;
  return getCustomizedSvgUrl(getBestPreviewUrl(icon), {
    ...customization,
    color,
  });
}

function mergeIcons(
  current: IconSearchIcon[],
  next: IconSearchIcon[],
): IconSearchIcon[] {
  const seen = new Set(current.map((icon) => icon.id));
  return current.concat(
    next.filter((icon) => {
      if (seen.has(icon.id)) return false;
      seen.add(icon.id);
      return true;
    }),
  );
}

function formatToolbarSummary(
  library: string,
  style: SearchStyle,
  size: number,
  color: string,
): string {
  const colorLabel =
    color === "currentColor" ? "Original" : color.toUpperCase();
  const filters = [formatCompactLibrary(library)];
  if (style !== "all") filters.push(SEARCH_STYLE_LABELS[style]);
  return [...filters, `${size}px`, colorLabel].join(" · ");
}

function formatCompactLibrary(library: string): string {
  if (library === "all") return "All libraries";
  return formatSourceSet(library).replace(/\s+Icons$/, "");
}

function formatColorLabel(color: string): string {
  return color === "currentColor" ? "Original color" : color;
}

function activeIcon(active: boolean) {
  return active ? Icon.Checkmark : undefined;
}

function normalizeOutputFormat(value: unknown): OutputFormat {
  if (
    value === "svg" ||
    value === "vue" ||
    value === "svelte" ||
    value === "tailwind" ||
    value === "url"
  )
    return value;
  return "react";
}

function normalizeSearchStyle(value: unknown): SearchStyle {
  if (
    value === "stroke" ||
    value === "solid" ||
    value === "duotone" ||
    value === "twotone" ||
    value === "sharp"
  )
    return value;
  return "all";
}

function sanitizeFileName(value: string): string {
  const withoutUnsafeCharacters = Array.from(value, (character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    const isControlCharacter = codePoint <= 31 || codePoint === 127;
    return isControlCharacter || '<>:"/\\|?*'.includes(character)
      ? "-"
      : character;
  }).join("");

  const sanitized = withoutUnsafeCharacters
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return sanitized || "icon";
}

function escapeMarkdown(value: string): string {
  return value.replace(/([\\`*_{}[\]()#+\-.!|>])/g, "\\$1");
}

function escapeBackticks(value: string): string {
  return value.replace(/`/g, "\\`");
}
