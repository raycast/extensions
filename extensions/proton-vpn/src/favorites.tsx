import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { openStatus, setupAction } from "./control";
import { FavoriteAction } from "./favorite-actions";
import { connectFavorite, loadFavorites } from "./favorite-connection";
import { favoriteGroup, favoriteId, favoriteTitle, resolveFavorite, type Favorite } from "./favorite-model";
import { reloadFavorites, saveFavorite, useFavorites } from "./favorite-store";
import { NoMatches, useListFilter } from "./no-matches";
import { ServerBrowser, connectionNotice } from "./search-servers";
import { appearance, drawRoute, flag, formatUpdated, loadIcon, quiet } from "./ui";

function Rename({ item }: { item: Favorite }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Rename Favorite"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Name"
            onSubmit={async ({ name }: { name: string }) => {
              if (await saveFavorite(item, { name })) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        defaultValue={item.name ?? ""}
        placeholder={favoriteTitle(item)}
        info="Leave blank to use the original destination."
      />
    </Form>
  );
}

export default function Favorites() {
  const items = useFavorites();
  const filter = useListFilter();
  const regular = !!items?.some((f) => !f.entry);
  const core = !!items?.some((f) => f.entry);
  const { data, isLoading, revalidate } = usePromise(loadFavorites, [regular, core], { execute: regular || core });
  const [request, setRequest] = useState<string>();
  const [working, setWorking] = useState(false);
  const busy = working || ((regular || core) && isLoading);
  const { report, standard, secure } = data ?? {};
  const status = report?.status;
  const connected = status?.state === "Connected" ? status : undefined;
  const refresh = async () => {
    await reloadFavorites();
    if (regular || core) await revalidate();
  };
  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );
  const browse = (
    <>
      <Action.Push
        title="Search Servers"
        icon={Icon.Globe}
        target={<ServerBrowser navigationTitle="Search Servers" />}
        onPop={() => void refresh()}
      />
      <Action.Push
        title="Secure Core"
        icon={Icon.Link}
        target={<ServerBrowser secureCore navigationTitle="Secure Core" />}
        onPop={() => void refresh()}
      />
    </>
  );
  const Label = List.Item.Detail.Metadata.Label;
  const row = (item: Favorite, i: number, group: Favorite[]) => {
    const id = favoriteId(item);
    const catalog = item.entry ? secure : standard;
    const place = resolveFavorite(item, catalog, connected);
    const target = place?.target;
    const title = favoriteTitle(item);
    const route = !!item.entry && !item.server;
    const active = !!(
      target &&
      connected &&
      connected.secureCore === target.secureCore &&
      connected.country === target.country &&
      (!target.city || target.city === connected.city) &&
      (!target.server || target.server === connected.server) &&
      (!item.entry || (item.entry === connected.entry && connected.session))
    );
    const pending = request === id;
    const issue = report && connectionNotice(report, !!catalog?.free, !!item.entry);
    const canConnect = target && report?.executable && !issue && !active;
    const connect = async () => {
      if (!target || !report?.executable || busy || !canConnect) return;
      setWorking(true);
      try {
        await connectFavorite(item, target, report.executable, {
          onRequest: () => setRequest(id),
          refresh: async () => (await revalidate()).report.status,
        });
      } finally {
        setWorking(false);
        setRequest(undefined);
      }
    };
    const state = pending ? "Connecting" : active ? "Connected" : place ? "Preview" : "Unknown";
    const reason = report?.error
      ? "CLI unavailable"
      : !status?.state && report?.step
        ? "Setup required"
        : (issue?.title ?? (!catalog ? "List unavailable" : !place ? "Unavailable" : undefined));
    const move = async (direction: "up" | "down") => {
      await saveFavorite(item, direction);
    };
    return (
      <List.Item
        key={id}
        id={id}
        title={item.name || title}
        subtitle={item.name ? title : item.city && !item.server ? item.country : undefined}
        keywords={[
          item.country,
          item.code,
          item.city,
          item.server,
          item.entry,
          item.entryCode,
          item.isDefault ? "default" : undefined,
        ].filter((x): x is string => !!x)}
        icon={
          pending
            ? appearance.Connecting
            : active
              ? appearance.Connected
              : !place
                ? quiet(Icon.Star)
                : item.server && place.load !== null
                  ? loadIcon(place.load)
                  : flag(item.code)
        }
        accessories={[
          ...(item.isDefault ? [{ icon: Icon.StarFilled, tooltip: "Default favorite" }] : []),
          ...(reason && !active
            ? [{ text: reason }]
            : place?.load != null
              ? [{ text: place.load + "%", tooltip: place.kind === "server" ? "Cached load" : "Lowest cached load" }]
              : []),
        ]}
        detail={
          <List.Item.Detail
            markdown={drawRoute({
              state,
              country: item.country,
              entry: item.entry,
              city: active ? connected?.city : (target?.city ?? item.city),
              secureCore: !!item.entry,
            })}
            metadata={
              <List.Item.Detail.Metadata>
                <Label
                  title="Status"
                  text={pending ? "Connection requested" : active ? "Connected" : (reason ?? "Available")}
                />
                <Label
                  title={item.entry ? "Route" : "Location"}
                  text={
                    item.entry
                      ? item.entry + " → " + item.country
                      : [item.city, item.country].filter(Boolean).join(", ")
                  }
                />
                <Label
                  title="Server"
                  text={
                    active
                      ? (connected?.server ?? "Unknown")
                      : (item.server ?? target?.server ?? (route ? "Unavailable" : "Automatic"))
                  }
                />
                {catalog?.updated && <Label title="List Updated" text={formatUpdated(catalog.updated)} />}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={
          !busy ? (
            <ActionPanel>
              {canConnect && (
                <Action
                  title={(connected ? "Switch to " : "Connect to ") + (target.server ?? title)}
                  icon={Icon.Power}
                  onAction={connect}
                />
              )}
              {target && !item.server && (
                <Action.Push
                  title={route ? "Browse Route Servers" : item.city ? "Browse Servers" : "Browse Cities"}
                  icon={Icon.ArrowRight}
                  target={<ServerBrowser scope={target} />}
                  onPop={() => void refresh()}
                />
              )}
              {report && (!report.status?.state || issue?.action === "setup") && (
                <Action {...setupAction("favorites")} icon={Icon.Book} />
              )}
              <Action title="Open Connection Status" icon={Icon.Heartbeat} onAction={openStatus} />
              <ActionPanel.Section title="Favorites">
                <Action
                  title={item.isDefault ? "Clear Default" : "Set as Default"}
                  icon={Icon.StarFilled}
                  onAction={async () => {
                    await saveFavorite(item, item.isDefault ? "clear" : "default");
                  }}
                />
                <Action.Push title="Rename Favorite" icon={Icon.Pencil} target={<Rename item={item} />} />
                {!filter.searchText && i > 0 && (
                  <Action title="Move Favorite Higher" icon={Icon.ArrowUp} onAction={() => move("up")} />
                )}
                {!filter.searchText && i < group.length - 1 && (
                  <Action title="Move Favorite Lower" icon={Icon.ArrowDown} onAction={() => move("down")} />
                )}
                <FavoriteAction item={item} saved={item} />
              </ActionPanel.Section>
              <ActionPanel.Section>
                {refreshAction}
                {browse}
              </ActionPanel.Section>
            </ActionPanel>
          ) : undefined
        }
      />
    );
  };
  const loading = items === undefined || (!!items?.length && !data && isLoading);
  return (
    <List
      {...filter}
      filtering={{ keepSectionOrder: true }}
      isLoading={busy || loading}
      isShowingDetail={loading || !!items?.length}
      searchBarPlaceholder="Search favorites…"
    >
      {loading && (
        <List.Item
          id="checking"
          title="Loading Favorites…"
          icon={appearance.Connecting}
          detail={<List.Item.Detail markdown={drawRoute({ state: "Loading" })} />}
        />
      )}
      {!loading && !items?.length && (
        <List.EmptyView
          icon={Icon.Star}
          title={items ? "No Favorites Yet" : "Couldn’t Read Favorites"}
          description={
            items
              ? "Press ⌘⇧F on a location, server, or Secure Core route to save it."
              : "Refresh to check local storage again."
          }
          actions={
            <ActionPanel>
              {items && browse}
              {refreshAction}
            </ActionPanel>
          }
        />
      )}
      {!!items?.length && filter.searchText && (
        <NoMatches
          title="No Matching Favorites"
          description="Try a name, location, or server ID."
          onClear={() => filter.onSearchTextChange("")}
        >
          {refreshAction}
        </NoMatches>
      )}
      {!loading &&
        items &&
        ["Locations", "Servers", "Secure Core"].map((group) => {
          const members = items.filter((f) => favoriteGroup(f) === group);
          return members.length ? (
            <List.Section key={group} title={group}>
              {members.map(row)}
            </List.Section>
          ) : null;
        })}
    </List>
  );
}
