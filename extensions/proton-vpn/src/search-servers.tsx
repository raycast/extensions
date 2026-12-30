import { favoriteFor, favoriteId, resolveFavorite, type Favorite } from "./favorite-model";
import { FavoriteAction, favoriteMap } from "./favorite-actions";
import { useFavorites, reloadFavorites } from "./favorite-store";
import { Action, ActionPanel, Detail, environment, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { join } from "node:path";
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pendingChange } from "./changes";
import { readDNS, dnsState } from "./dns";
import { changeConnection, openCommand, openStatus, setupAction } from "./control";
import {
  canSelect,
  detailWindowIds,
  indexDirectory,
  nextDetailAnchor,
  parseDirectoryWithRaw,
  readCachedDirectory,
  readDirectory,
  search,
  writeDirectoryCache,
  type Catalog,
  type Place,
  type Selection,
} from "./servers";
import { needsSetup } from "./onboarding";
import { NoMatches } from "./no-matches";
import { findClient, readStatus, readStatusAndDirectory, type Report } from "./status";
import { appearance, attention, drawRoute, flag, formatCount, formatUpdated, loadIcon, plain, tint } from "./ui";
import { tagText, warning } from "./route";

const pageSize = 80;
const maxRenderItems = 400;
const filterDelayMs = 85;
const detailHead = 12;
const detailRadius = 12;
const detailMargin = 6;

type Notice = { title: string; text: string; action?: "status" | "setup" | "quick" };
type Status = NonNullable<Report["status"]>;
type RequestState = { id: string; server?: string; motionId: number; done?: boolean };
const emptyNotices: Notice[] = [];

// Show the first reason a connection can't be made, without hiding the directory.
export function connectionNotice(
  { pending, status, officialApp }: Report,
  free: boolean,
  secureCore: boolean,
): Notice | undefined {
  if (pending)
    return {
      title: "VPN Change Pending",
      text: "Wait for the CLI to finish, then refresh. If the warning remains, open **Connection Status** and choose **Review Interrupted Change**.",
      action: "status",
    };
  if (!status?.state)
    return { title: "Check CLI Sign-In", text: "Open **Connection Status** for CLI sign-in help.", action: "status" };
  if (status.state === "Dropped")
    return {
      title: "Connection Dropped",
      text: "Open **Connection Status** and disconnect or reconnect before choosing a server.",
      action: "status",
    };
  if (status.state === "Connecting")
    return {
      title: "Connection in Progress",
      text: "Wait for the current connection to finish, then refresh.",
      action: "status",
    };
  if (officialApp)
    return {
      title: "Official App Running",
      text: "The official app manages a separate VPN connection. Quit it, then refresh to connect with the CLI.",
    };
  if (officialApp !== false)
    return {
      title: "Official App Not Checked",
      text: "Raycast couldn’t tell whether the official app is running. Quit it if it’s open, then refresh.",
    };
  if (status.helper !== "present")
    return {
      title: "Check CLI Helper",
      text: "Open **Set up Proton VPN** to check the helper before connecting.",
      action: "setup",
    };
  if (secureCore && status.state === "Connected" && !status.session)
    return {
      title: "Session Not Verified",
      text: "Raycast needs to verify the current session before switching Secure Core routes. Press **⌘R** to check again.",
    };
  if (free)
    return {
      title: "Paid Plan Needed",
      text: "The CLI’s saved plan is Free. Choosing a location requires a paid plan. When disconnected, **Quick Connect** connects you to a server automatically.",
      action: status.state === "Disconnected" ? "quick" : "status",
    };
}

async function load(secureCore: boolean, signal?: AbortSignal) {
  const pendingPromise = pendingChange(environment.supportPath);
  const dnsPromise = readDNS();
  const bin = await findClient().catch(() => undefined);
  const candidateExecutable =
    typeof bin === "string" && bin !== "brew" && bin !== "conflict" ? join(bin, "protonvpn") : undefined;
  const cacheProbe = candidateExecutable
    ? await readCachedDirectory(candidateExecutable, secureCore, environment.supportPath, signal).catch(() => undefined)
    : undefined;

  let report: Report;
  let loadedCatalog: Catalog | undefined;
  let directoryError: boolean | undefined;

  if (cacheProbe?.catalog) {
    report = await readStatus(signal);
    if (report.executable === candidateExecutable && report.status?.state) {
      loadedCatalog = cacheProbe.catalog;
    } else if (report.executable && report.status?.state) {
      try {
        loadedCatalog = await readDirectory(report.executable, secureCore, signal, environment.supportPath);
      } catch {
        directoryError = true;
      }
    }
  } else {
    const combined = await readStatusAndDirectory(secureCore, (raw) => parseDirectoryWithRaw(raw, secureCore), signal);
    report = combined.report;
    directoryError = combined.directoryError;
    if (combined.catalog) {
      loadedCatalog = combined.catalog.catalog;
      if (report.executable) {
        const cacheKey = report.executable === candidateExecutable ? cacheProbe?.key : undefined;
        await writeDirectoryCache(
          report.executable,
          secureCore,
          environment.supportPath,
          combined.catalog.directory,
          combined.catalog.catalog,
          cacheKey,
        );
      }
    }
  }

  const [pending, services] = await Promise.all([pendingPromise, dnsPromise]);
  const { status, executable } = report;
  if (!executable || !status)
    return {
      setup: !pending,
      error:
        report.error ??
        (pending ? "Review the pending change in Connection Status." : "Open “Set up Proton VPN” to check the CLI."),
    };
  const setup = !pending && (needsSetup(report) || report.officialApp !== false);
  if (!pending && !status.state) return { setup: true, error: "Open “Set up Proton VPN” to check setup and sign-in." };
  if (directoryError)
    return { setup, error: "Couldn’t read the CLI’s server list. Check your installation and refresh." };
  const catalog = loadedCatalog ?? indexDirectory({ countries: [], updated: null, free: false }, secureCore);
  if (secureCore && catalog.free)
    return {
      setup,
      title: "Secure Core Needs a Paid Plan",
      error: "The CLI’s saved plan is Free. Use Quick Connect for a regular VPN connection.",
    };
  if (secureCore && !catalog.servers.length)
    return {
      setup,
      title: "No Secure Core Routes",
      error: "The CLI’s saved list has no eligible routes. Check your plan, then refresh.",
    };
  if (!secureCore && !catalog.countries.length)
    return {
      setup,
      title: "No Online Servers",
      error:
        "The CLI’s saved list shows no online servers. Check sign-in, then refresh. Quick Connect can update the list by starting a VPN connection.",
    };
  const dns = status.state === "Disconnected" ? dnsState(services) : "absent";
  const blocked = connectionNotice({ ...report, pending }, catalog.free, secureCore);
  const caution: Notice | undefined =
    dns === "absent"
      ? undefined
      : {
          title: dns === "unknown" ? "DNS Not Verified" : "Check DNS Settings",
          text:
            (dns === "unknown" ? "Raycast couldn’t read your DNS settings." : "Proton DNS is still set on this Mac.") +
            " Check **Connection Status** before connecting. The CLI can clear entire DNS lists that contain its tunnel address.",
          action: "status",
        };
  return {
    catalog,
    setup,
    blocked,
    notices: [blocked, caution].filter((notice) => notice !== undefined),
    current: status.state === "Connected" ? status : undefined,
  };
}

type Loaded = Awaited<ReturnType<typeof load>>;

const features = (place: Place) =>
  [
    place.target.secureCore && "Secure Core",
    place.p2p && "P2P",
    place.streaming && "Streaming",
    place.smart && "Smart Routing",
  ].filter((name) => typeof name === "string");

const drawPlace = ({ target, load, kind }: Place) =>
  drawRoute({
    state: "Preview",
    city: target.city,
    country: target.country,
    entry: target.entry,
    ...(kind === "server" && load !== null && { load }),
  });

const drawCurrent = (current: Status | undefined, motionId?: number) =>
  drawRoute({
    state: "Connected",
    city: current?.city,
    country: current?.country,
    secureCore: current?.secureCore,
    entry: current?.entry,
    arrived: !!motionId,
    motionId,
  });

// A matching directory ID alone can't prove the active entry or even the route type.
function sameRoute(current: Status | undefined, target: Selection) {
  return target.secureCore
    ? current?.secureCore === true &&
        current.entry === target.entry &&
        current.country === target.country &&
        !!current.session
    : current?.secureCore === false;
}

function ServerDetails({
  place,
  active,
  current,
  updated,
  connectTitle,
  onConnect,
}: {
  place: Place;
  active: boolean;
  current?: Status;
  updated?: string;
  connectTitle: string;
  onConnect?: () => void;
}) {
  const { pop } = useNavigation();
  const { target } = place;
  const favorites = useFavorites();
  const item = favoriteFor(target);
  const saved = favorites?.find((f) => favoriteId(f) === favoriteId(item));
  // The arrival plays once, in the list.
  const drawing = useMemo(() => (active ? drawCurrent(current) : drawPlace(place)), [active, current, place]);
  const names = features(place);
  const { Label, TagList, Separator } = Detail.Metadata;
  return (
    <Detail
      navigationTitle={place.title}
      markdown={drawing}
      metadata={
        <Detail.Metadata>
          <Label
            title="Status"
            text={active ? "Connected" : "Preview"}
            icon={active ? appearance.Connected : appearance.Disconnected}
          />
          {target.entry && <Label title="Entry" text={target.entry} />}
          <Label
            title={target.entry ? "Exit" : place.smart ? "IP Country" : "Country"}
            text={target.country}
            icon={target.country.length <= 24 ? flag(target.code) : undefined}
          />
          {/* Keep the details to six rows. The drawing shows the exit city on two-hop routes. */}
          {target.city && !target.entry && <Label title="City" text={target.city} />}
          {!target.entry && <Separator />}
          <Label
            title="Cached Load"
            text={place.load !== null ? `${place.load}%` : "Unknown"}
            icon={place.load !== null ? loadIcon(place.load) : undefined}
          />
          {names.length > 0 ? (
            <TagList title="Features">
              {names.map((name) => (
                <TagList.Item key={name} text={name} color={tagText} />
              ))}
            </TagList>
          ) : (
            <Label title="Features" text="Standard" />
          )}
          {place.smart ? (
            <Label title="Physical Server" text="Outside the IP country" />
          ) : (
            updated && <Label title="List Updated" text={updated} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {onConnect && (
            <Action
              title={connectTitle}
              icon={Icon.Power}
              onAction={() => {
                // The list shows progress and the result.
                pop();
                onConnect();
              }}
            />
          )}
          {favorites && <FavoriteAction item={item} saved={saved} />}
          <Action.CopyToClipboard
            title="Copy Server Name"
            content={place.title}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <Action title="Open Connection Status" icon={Icon.Heartbeat} onAction={openStatus} />
        </ActionPanel>
      }
    />
  );
}

type RowContext = {
  favorites?: Map<string, Favorite>;
  pinned: Set<string>;
  catalog?: Catalog;
  data?: Loaded;
  current?: Status;
  busy: boolean;
  blocked?: Notice;
  updated?: string;
  scope?: Selection;
  commonActions: ReactNode;
  onConnect: (place: Place) => void;
  onSettle: () => void;
  onChildChanged: () => void;
  onChildPop: () => void;
};

type ServerRowProps = {
  place: Place;
  grouped?: boolean;
  showDetail: boolean;
  request?: RequestState;
  context: RowContext;
};

const ServerRow = memo(function ServerRow({ place, grouped = false, showDetail, request, context }: ServerRowProps) {
  const {
    catalog,
    data,
    current,
    busy,
    blocked,
    updated,
    scope,
    commonActions,
    onConnect,
    onSettle,
    onChildChanged,
    onChildPop,
  } = context;
  const { target, kind } = place;
  const item = favoriteFor(target, grouped);
  const saved = context.favorites?.get(favoriteId(item));
  const pinned = !scope && context.pinned.has(place.id);
  const matchesConnection =
    !!current &&
    sameRoute(current, target) &&
    (kind === "server" && !grouped
      ? current.server === place.title
      : current.country === target.country && (grouped || kind === "country" || current.city === target.city));
  // A grouped route stands for several servers, but connects to the one it names.
  const exact = kind === "server" && current?.server === place.title;
  // A different server on the same route is still a preview.
  const active = matchesConnection && (!grouped || exact);
  const selectable = kind !== "city" || !catalog || canSelect(catalog, target);
  // The CLI would leave a matching country, city or exact server unchanged.
  const connectable = !!catalog && !busy && !blocked && !(active && current?.server) && selectable;
  const connectTitle = (current ? "Switch to " : "Connect to ") + place.title;
  const requested = !!request && !request.done;

  let detail: ReactNode = !showDetail ? <List.Item.Detail markdown={plain(place.title)} /> : undefined;
  if (showDetail) {
    const drawing = requested
      ? drawRoute({
          state: "Connecting",
          city: target.city,
          country: target.country,
          entry: target.entry,
          motionId: request.motionId,
        })
      : active
        ? drawCurrent(current, request?.done ? request.motionId : undefined)
        : drawPlace(place);
    const Label = List.Item.Detail.Metadata.Label;
    const connection = requested ? (
      <Label title="Connection" text="Requested" icon={appearance.Connecting} />
    ) : matchesConnection && current?.server ? (
      <Label title="Connected Server" text={current.server} icon={appearance.Connected} />
    ) : blocked ? (
      <Label title="Browse Only" text={blocked.title} icon={attention} />
    ) : !selectable ? (
      <Label title="Connection" text="Choose a specific server" />
    ) : kind !== "server" ? (
      <Label title={current ? "Switch (⌘↵)" : "Connect (⌘↵)"} text="CLI chooses the server" />
    ) : undefined;
    const names = features(place);
    const cities = kind === "country" ? (catalog?.cityCountByCountry.get(target.code) ?? 0) : 0;
    const count = grouped || kind !== "server" ? formatCount(place.count) : "";
    detail = (
      <List.Item.Detail
        markdown={drawing}
        metadata={
          // Keep this to four rows. More slide under Raycast’s action bar.
          <List.Item.Detail.Metadata>
            {connection}
            {kind === "server" ? (
              <Label
                title={grouped ? (matchesConnection && !exact ? "Selected Server" : "Server") : "Cached Load"}
                text={[
                  grouped && place.title,
                  place.load === null ? "Unknown" : `${place.load}%${grouped ? " load" : ""}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ) : (
              <Label title="Servers" text={cities > 1 ? `${count} · ${cities} cities` : count} />
            )}
            {grouped && <Label title="Servers on Route" text={count} />}
            {kind !== "server" && (
              <Label title="Lowest Cached Load" text={place.load !== null ? `${place.load}%` : "Unknown"} />
            )}
            <Label
              title={kind === "server" ? "Features" : "Available Features"}
              text={names.length ? names.join(" · ") : "Standard"}
            />
            {updated && (!connection || (kind === "server" && !grouped)) && (
              <Label title="List Updated" text={updated} />
            )}
          </List.Item.Detail.Metadata>
        }
      />
    );
  }

  const browse = (name: string) => (
    <Action.Push
      title={name}
      icon={Icon.ArrowRight}
      target={<ServerBrowser scope={place.target} initial={data} onChanged={onChildChanged} />}
      onPush={onSettle}
      onPop={onChildPop}
    />
  );

  return (
    <List.Item
      id={place.id}
      icon={
        requested
          ? appearance.Connecting
          : active
            ? appearance.Connected
            : grouped || kind === "country"
              ? flag(target.code)
              : kind === "city"
                ? tint(Icon.Building)
                : place.load !== null
                  ? loadIcon(place.load)
                  : tint(Icon.HardDrive)
      }
      title={{
        value: (pinned && saved?.name) || (grouped ? target.country : place.title),
        tooltip: grouped
          ? `${target.entry} → ${target.country} · ${place.title}`
          : [place.title, place.subtitle].filter(Boolean).join(" · "),
      }}
      subtitle={pinned && grouped ? "via " + target.entry : kind === "city" && !scope ? target.country : undefined}
      accessories={[
        ...(saved
          ? [{ icon: Icon.StarFilled, tooltip: saved.isDefault ? "Default favorite" : (saved.name ?? "Favorite") }]
          : []),
        ...(kind === "server" && !grouped && place.load !== null
          ? [{ text: place.load + "%", tooltip: "Cached server load" }]
          : []),
      ]}
      detail={detail}
      actions={
        busy ? undefined : (
          <ActionPanel>
            <ActionPanel.Section>
              {kind !== "server" && browse(kind === "country" ? "Browse Cities" : "Browse Servers")}
              {connectable && <Action title={connectTitle} icon={Icon.Power} onAction={() => onConnect(place)} />}
              {target.secureCore && !scope && (place.count > 1 || matchesConnection) && browse("Browse Route Servers")}
              {kind === "server" && (
                <Action.Push
                  title="View Server Details"
                  icon={Icon.Info}
                  target={
                    <ServerDetails
                      place={place}
                      active={active && exact}
                      current={active && exact ? current : undefined}
                      updated={updated}
                      connectTitle={connectTitle}
                      onConnect={connectable ? () => onConnect(place) : undefined}
                    />
                  }
                  onPush={onSettle}
                />
              )}
            </ActionPanel.Section>
            {context.favorites && (kind !== "city" || !!target.city) && (
              <ActionPanel.Section title="Favorites">
                <FavoriteAction item={item} saved={saved} />
                {grouped && (
                  <FavoriteAction
                    item={favoriteFor(target)}
                    saved={context.favorites.get(favoriteId(favoriteFor(target)))}
                    label={place.title}
                    shortcut={false}
                  />
                )}
                <Action title="Open Favorites" icon={Icon.StarFilled} onAction={() => openCommand("favorites")} />
              </ActionPanel.Section>
            )}
            {commonActions}
          </ActionPanel>
        )
      }
    />
  );
});

export function ServerBrowser({
  scope,
  secureCore = scope?.secureCore ?? false,
  initial,
  onChanged,
  navigationTitle,
}: {
  scope?: Selection;
  secureCore?: boolean;
  initial?: Loaded;
  onChanged?: () => void;
  // Only a pushed view sets a title. Raycast already shows the command’s own.
  navigationTitle?: string;
}) {
  const items = useFavorites();
  const favorites = useMemo(() => (items ? favoriteMap(items) : undefined), [items]);
  const { pop } = useNavigation();
  const abortable = useRef<AbortController | null>(null);
  const childChanged = useRef(false);
  const selected = useRef<string>(undefined);
  const queryRef = useRef("");
  const listQueryRef = useRef("");
  const filterTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const visibleIdsRef = useRef<string[]>([]);
  const visibleIndexRef = useRef<Map<string, number>>(new Map());
  const detailAnchorRef = useRef<string>(undefined);
  const departingIdRef = useRef<string>(undefined);
  const querySelectionRef = useRef(false);
  const [detailAnchorId, setDetailAnchorId] = useState<string>();
  const [departingId, setDepartingId] = useState<string>();
  const [querySelection, setQuerySelection] = useState(false);
  const [query, setQuery] = useState("");
  const [listQuery, setListQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Drives the drawing only. The CLI’s own state decides what counts as connected.
  const [request, setRequest] = useState<RequestState>();
  // The arrival must not replay when a row or this view is revisited.
  const settle = useCallback(() => setRequest((value) => (value?.done ? undefined : value)), []);
  const {
    data: loaded,
    isLoading,
    revalidate,
  } = usePromise((isSecure: boolean) => load(isSecure, abortable.current?.signal), [secureCore], {
    abortable,
    execute: !initial,
  });
  const data = loaded ?? initial;
  const { catalog, current, blocked, notices = emptyNotices } = data ?? {};
  const results = useMemo(() => (catalog ? search(catalog, listQuery, scope) : undefined), [catalog, listQuery, scope]);
  const title = scope
    ? scope.secureCore
      ? scope.entry + " → " + scope.country
      : scope.city || scope.country
    : navigationTitle;
  const updated = useMemo(() => (catalog?.updated ? formatUpdated(catalog.updated) : undefined), [catalog?.updated]);

  const applyListQuery = useCallback((nextQuery: string) => {
    if (nextQuery === listQueryRef.current) return;
    listQueryRef.current = nextQuery;
    setListQuery(nextQuery);
    setLimit(pageSize);
    setDetailAnchorId(undefined);
    setDepartingId(selected.current);
    setQuerySelection(true);
  }, []);

  const refreshList = async () => {
    // Keep later pages mounted so refreshing doesn’t discard the selection.
    if (isLoading || refreshing || connecting) return;
    if (filterTimerRef.current !== undefined) {
      clearTimeout(filterTimerRef.current);
      filterTimerRef.current = undefined;
      applyListQuery(queryRef.current);
    }
    setRequest(undefined);
    setQuerySelection(false);
    setDepartingId(undefined);
    if (selected.current && visibleIndexRef.current.has(selected.current)) {
      setDetailAnchorId(selected.current);
    }
    setRefreshing(true);
    void reloadFavorites();
    onChanged?.();
    try {
      await revalidate();
    } finally {
      setRefreshing(false);
    }
  };
  const refreshRef = useRef(refreshList);
  refreshRef.current = refreshList;
  const handleRefresh = useCallback(() => {
    void refreshRef.current();
  }, []);

  const handleChildPop = () => {
    if (!childChanged.current) return;
    childChanged.current = false;
    setQuerySelection(false);
    setDepartingId(undefined);
    if (selected.current && visibleIndexRef.current.has(selected.current)) {
      setDetailAnchorId(selected.current);
    }
    onChanged?.();
    void revalidate();
  };
  const childPopRef = useRef(handleChildPop);
  childPopRef.current = handleChildPop;
  const onChildPop = useCallback(() => {
    childPopRef.current();
  }, []);
  const markChildChanged = useCallback(() => {
    childChanged.current = true;
  }, []);

  async function connect(place: Place) {
    if (connecting) return;
    setConnecting(true);
    setRequest(undefined);
    try {
      const target = { id: place.id, server: place.target.server, motionId: Date.now() };
      const confirmed = await changeConnection(place.target, {
        onRequest: () => setRequest(target),
        refresh: async () => {
          onChanged?.();
          return (await revalidate()).current;
        },
      });
      setRequest(confirmed ? { ...target, done: true } : undefined);
    } finally {
      setConnecting(false);
    }
  }
  const connectRef = useRef(connect);
  connectRef.current = connect;
  const handleConnect = useCallback((place: Place) => {
    void connectRef.current(place);
  }, []);

  const busy = isLoading || refreshing || connecting;
  const statusAction = useMemo(
    () => <Action title="Open Connection Status" icon={Icon.Heartbeat} onAction={openStatus} />,
    [],
  );
  const refreshAction = useMemo(
    () =>
      !busy && (
        <Action
          title="Refresh Server List"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={handleRefresh}
        />
      ),
    [busy, handleRefresh],
  );
  const setup = useMemo(
    () => data?.setup && <Action {...setupAction(secureCore ? "secure-core" : "search-servers")} icon={Icon.Book} />,
    [data?.setup, secureCore],
  );
  const commonActions = useMemo(
    () =>
      !busy && (
        <ActionPanel.Section title="Server List">
          {setup}
          {refreshAction}
          {statusAction}
        </ActionPanel.Section>
      ),
    [busy, setup, refreshAction, statusAction],
  );
  const Label = List.Item.Detail.Metadata.Label;
  const connectedLabel = <Label title="Status" text="Connected" icon={appearance.Connected} />;

  const noticeAction = (action: Notice["action"]) =>
    action === "status" ? (
      statusAction
    ) : action === "setup" ? (
      setup
    ) : action === "quick" ? (
      <Action title="Run Quick Connect" icon={Icon.Power} onAction={() => openCommand("quick-connect")} />
    ) : (
      refreshAction
    );
  const attentionRows = notices.length > 0 && (
    <List.Section title="Needs Attention">
      {notices.map(({ title, text, action }) => (
        <List.Item
          key={title}
          id={title}
          title={title}
          icon={attention}
          detail={<List.Item.Detail markdown={`### ${title}\n\n${text}`} />}
          actions={
            <ActionPanel>
              {noticeAction(action)}
              {action && refreshAction}
              {action !== "status" && statusAction}
              {action !== "setup" && setup}
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );

  const typing = !!listQuery.trim();
  const currentRow = useMemo(
    () =>
      current && !scope && !typing
        ? catalog?.servers.find((s) => s.title === current.server && sameRoute(current, s.target))
        : undefined,
    [current, scope, typing, catalog],
  );
  // Secure Core lists one row per route, under the country where traffic enters.
  const grouped = secureCore && !scope && !listQuery.includes("#");
  const pinned = useMemo(() => {
    if (!items || !catalog || scope || typing) return [];
    return items.flatMap((f) => {
      const row = resolveFavorite(f, catalog);
      if (!row || row.id === currentRow?.id) return [];
      return [row];
    });
  }, [items, catalog, scope, typing, currentRow]);
  const pinnedIds = useMemo(() => new Set(pinned.map((place) => place.id)), [pinned]);
  const rows = useMemo(() => {
    if (!results || !pinnedIds.size) return results;
    return {
      ...results,
      countries: results.countries.filter((row) => !pinnedIds.has(row.id)),
      servers: results.servers.filter((row) => !pinnedIds.has(row.id)),
    };
  }, [results, pinnedIds]);
  const ordered = useMemo(
    () =>
      grouped
        ? [...(rows?.servers ?? [])].sort((a, b) => (a.target.entry ?? "").localeCompare(b.target.entry ?? ""))
        : (rows?.servers ?? []),
    [rows, grouped],
  );
  const matches = useMemo(
    () => (currentRow && !grouped ? ordered.filter((item) => item.id !== currentRow.id) : ordered),
    [ordered, currentRow, grouped],
  );
  const cappedLimit = Math.min(limit, maxRenderItems);
  const visibleServers = useMemo(() => matches.slice(0, cappedLimit), [matches, cappedLimit]);
  const serverSubtitle =
    matches.length > maxRenderItems
      ? `First ${maxRenderItems} of ${formatCount(matches.length)}`
      : formatCount(matches.length);
  const entryGroups = useMemo(() => {
    if (!grouped) return [];
    const totals = new Map<string | undefined, number>();
    for (const item of matches) totals.set(item.target.entry, (totals.get(item.target.entry) ?? 0) + 1);
    const groups = new Map<string | undefined, Place[]>();
    for (const item of visibleServers) {
      const list = groups.get(item.target.entry);
      if (list) list.push(item);
      else groups.set(item.target.entry, [item]);
    }
    return [...groups.entries()].map(([entry, items]) => ({
      entry,
      items,
      subtitle: formatCount(totals.get(entry) ?? 0),
    }));
  }, [grouped, matches, visibleServers]);
  const found = !!results && results.countries.length + results.cities.length + results.servers.length > 0;
  const fallbackCurrent = found && !!current?.server && !currentRow && !scope && !typing;
  const visibleIds = useMemo(() => {
    const ids: string[] = [];
    if (found && !typing) {
      for (const notice of notices) ids.push(notice.title);
    }
    if (currentRow) ids.push(currentRow.id);
    else if (fallbackCurrent) ids.push("current");
    for (const place of pinned) ids.push(place.id);
    if (rows) {
      for (const place of rows.countries) ids.push(place.id);
      for (const place of rows.cities) ids.push(place.id);
    }
    if (grouped) {
      for (const group of entryGroups) {
        for (const place of group.items) ids.push(place.id);
      }
    } else {
      for (const place of visibleServers) ids.push(place.id);
    }
    if (found && typing) {
      for (const notice of notices) ids.push(notice.title);
    }
    return ids;
  }, [found, typing, notices, currentRow, fallbackCurrent, pinned, rows, grouped, entryGroups, visibleServers]);
  const visibleIndex = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < visibleIds.length; i++) map.set(visibleIds[i], i);
    return map;
  }, [visibleIds]);
  const detailIds = useMemo(
    () => detailWindowIds(visibleIds, visibleIndex, detailAnchorId, request?.id, detailHead, detailRadius, departingId),
    [visibleIds, visibleIndex, detailAnchorId, request?.id, departingId],
  );
  const firstVisibleId = visibleIds[0];
  const selectedItemId = querySelection ? firstVisibleId : undefined;
  visibleIdsRef.current = visibleIds;
  visibleIndexRef.current = visibleIndex;
  detailAnchorRef.current = detailAnchorId;
  departingIdRef.current = departingId;
  querySelectionRef.current = querySelection;
  useEffect(
    () => () => {
      if (filterTimerRef.current !== undefined) clearTimeout(filterTimerRef.current);
    },
    [],
  );
  useEffect(() => {
    if (selected.current && !visibleIndex.has(selected.current)) {
      selected.current = undefined;
    }
    if (departingId && !visibleIndex.has(departingId)) {
      setDepartingId(undefined);
    }
    if (querySelection && firstVisibleId && selected.current === firstVisibleId) {
      setQuerySelection(false);
      if (departingId) setDepartingId(undefined);
    }
  }, [querySelection, firstVisibleId, visibleIndex, departingId]);
  // The first check has nothing to list yet. Later ones keep the list on screen.
  const checking = isLoading && !data;
  const showList = checking || found;
  const searchTextChanged = useCallback(
    (value: string) => {
      if (value === queryRef.current) return;
      queryRef.current = value;
      setQuery(value);
      if (filterTimerRef.current !== undefined) {
        clearTimeout(filterTimerRef.current);
        filterTimerRef.current = undefined;
      }
      if (!value.trim()) {
        applyListQuery(value);
        return;
      }
      filterTimerRef.current = setTimeout(() => {
        filterTimerRef.current = undefined;
        applyListQuery(queryRef.current);
      }, filterDelayMs);
    },
    [applyListQuery],
  );
  const handleSelectionChange = useCallback(
    (id: string | null) => {
      const next = id ?? undefined;
      if (!next) {
        if (visibleIdsRef.current.length === 0) selected.current = undefined;
        return;
      }
      const nextIndex = visibleIndexRef.current.get(next);
      if (nextIndex === undefined) return;
      if (querySelectionRef.current) setQuerySelection(false);
      if (departingIdRef.current !== undefined) setDepartingId(undefined);
      if (next === selected.current) return;
      const prev = selected.current;
      if (prev) settle();
      selected.current = next;
      const prevIndex = prev !== undefined ? visibleIndexRef.current.get(prev) : undefined;
      const nextAnchor = nextDetailAnchor(
        visibleIdsRef.current,
        visibleIndexRef.current,
        detailAnchorRef.current,
        nextIndex,
        prevIndex,
        detailHead,
        detailRadius,
        detailMargin,
      );
      if (nextAnchor !== detailAnchorRef.current) {
        setDetailAnchorId(nextAnchor);
      }
    },
    [settle],
  );
  const rowContext = useMemo<RowContext>(
    () => ({
      pinned: pinnedIds,
      favorites,
      catalog,
      data,
      current,
      busy,
      blocked,
      updated,
      scope,
      commonActions,
      onConnect: handleConnect,
      onSettle: settle,
      onChildChanged: markChildChanged,
      onChildPop,
    }),
    [
      pinnedIds,
      favorites,
      catalog,
      data,
      current,
      busy,
      blocked,
      updated,
      scope,
      commonActions,
      handleConnect,
      settle,
      markChildChanged,
      onChildPop,
    ],
  );
  const renderRow = (place: Place, isGrouped = false) => {
    const rowRequest = request?.id === place.id && request.server === place.target.server ? request : undefined;
    return (
      <ServerRow
        key={place.id}
        place={place}
        grouped={isGrouped}
        showDetail={detailIds.has(place.id)}
        request={rowRequest}
        context={rowContext}
      />
    );
  };

  return (
    <List
      navigationTitle={title}
      isLoading={busy}
      isShowingDetail={showList}
      filtering={false}
      searchText={query}
      selectedItemId={selectedItemId}
      searchBarPlaceholder={
        secureCore
          ? scope
            ? "Search by server name…"
            : "Search entry, exit, city, or server…"
          : scope?.city !== undefined
            ? "Search by server name…"
            : scope
              ? "Search cities or servers…"
              : "Search countries, cities, or servers…"
      }
      onSearchTextChange={searchTextChanged}
      onSelectionChange={handleSelectionChange}
      pagination={{
        pageSize,
        hasMore: matches.length > cappedLimit && cappedLimit < maxRenderItems,
        onLoadMore: () => setLimit((n) => Math.min(n + pageSize, maxRenderItems)),
      }}
    >
      {checking && (
        <List.Item
          id="checking"
          title="Loading Servers…"
          icon={appearance.Connecting}
          detail={<List.Item.Detail markdown={drawRoute({ state: "Loading" })} />}
        />
      )}
      {!showList && catalog && typing && (
        <NoMatches
          onClear={() => searchTextChanged("")}
          title={secureCore && !scope ? "No Matching Routes" : "No Matching Servers"}
          description={
            scope
              ? "Try another server ID or go back to search all locations."
              : secureCore
                ? "Search by entry, exit, city, or server ID."
                : "Search by country, country code, city, or server ID."
          }
        >
          {commonActions}
        </NoMatches>
      )}
      {!showList && catalog && !typing && (
        <List.EmptyView
          icon={attention}
          title="No Servers Available Here"
          description="This location is no longer in the cached list. Go back to choose another."
          actions={
            <ActionPanel>
              <Action title="Go Back" icon={Icon.ArrowLeft} onAction={pop} />
              {commonActions}
            </ActionPanel>
          }
        />
      )}
      {!showList && !catalog && (
        <List.EmptyView
          icon={data?.title ? { source: secureCore ? Icon.Link : Icon.Globe, tintColor: warning } : attention}
          title={data?.title ?? "Server List Unavailable"}
          description={data?.error ?? "Couldn’t read the CLI’s server list. Refresh to try again."}
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      )}
      {found && !typing && attentionRows}
      {currentRow && <List.Section title="Current Server">{renderRow(currentRow)}</List.Section>}
      {fallbackCurrent && current?.server && (
        <List.Section title="Current Server">
          <List.Item
            id="current"
            title={current.server}
            icon={appearance.Connected}
            detail={
              <List.Item.Detail
                markdown={drawCurrent(current)}
                metadata={
                  <List.Item.Detail.Metadata>
                    {connectedLabel}
                    <Label
                      title="Connection"
                      text={
                        current.secureCore ? "Secure Core" : current.secureCore === false ? "Regular" : "Unverified"
                      }
                    />
                    {current.load !== undefined && <Label title="Load" text={`${current.load}%`} />}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                {statusAction}
                {refreshAction}
                {setup}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {pinned.length > 0 && (
        <List.Section title="Favorites">
          {pinned.map((place) => renderRow(place, place.id.startsWith("route-")))}
        </List.Section>
      )}
      {rows && rows.countries.length > 0 && (
        <List.Section title="Countries" subtitle={formatCount(rows.countries.length)}>
          {rows.countries.map((place) => renderRow(place))}
        </List.Section>
      )}
      {rows && rows.cities.length > 0 && (
        <List.Section title="Cities" subtitle={formatCount(rows.cities.length)}>
          {rows.cities.map((place) => renderRow(place))}
        </List.Section>
      )}
      {!grouped && visibleServers.length > 0 && (
        <List.Section title="Servers by Load" subtitle={serverSubtitle}>
          {visibleServers.map((place) => renderRow(place))}
        </List.Section>
      )}
      {entryGroups.map(({ entry, items, subtitle }) => (
        <List.Section key={entry} title={"Via " + entry} subtitle={subtitle}>
          {items.map((place) => renderRow(place, true))}
        </List.Section>
      ))}
      {found && typing && attentionRows}
    </List>
  );
}

export default function Command() {
  return <ServerBrowser />;
}
