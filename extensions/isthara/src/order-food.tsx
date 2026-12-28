import { Action, ActionPanel, Color, Icon, Keyboard, LaunchProps, List, useNavigation } from "@raycast/api";
import { useCachedState, useCachedPromise, useFrecencySorting, useLocalStorage } from "@raycast/utils";
import { useMemo, useState } from "react";
import { Authenticated, LogOutAction, useAuth } from "./components/Authenticated";
import { CartView } from "./components/CartView";
import { ChooseFoodCourts } from "./components/ChooseFoodCourts";
import { MenuItemRow, MenuList, cartCounts } from "./components/MenuList";
import { OrdersView } from "./components/OrdersView";
import { getMenu } from "./lib/api";
import { FoodCourtOption, courtLabels } from "./lib/foodcourts";
import { clean, plural, rankScore, ratingText, titleCase, topCategories } from "./lib/format";
import { useCart, useFoodCourts, useShowingDetail, useVendors } from "./lib/hooks";
import { MY_COURTS_KEY } from "./lib/my-courts";
import { addToCart } from "./lib/order";
import { restaurantMatches, searchMenu } from "./lib/search";
import { MenuItem } from "./lib/types";
import { Vendor, closedSet } from "./lib/vendors";

// The ⌘P menu's resting entry, which names the food courts picked.
const ALL = "all";

export default function Command(props: LaunchProps<{ arguments: Arguments.OrderFood }>) {
  return (
    <Authenticated>
      <OrderFood initialSearch={props.arguments.query ?? props.fallbackText ?? ""} />
    </Authenticated>
  );
}

async function loadMenus(ids: string[]): Promise<MenuItem[]> {
  return (await Promise.all(ids.map(getMenu))).flat();
}

type Restaurant = Vendor & { court: FoodCourtOption; items: MenuItem[]; categories: string };

function OrderFood({ initialSearch }: { initialSearch: string }) {
  const { session } = useAuth();
  const { push } = useNavigation();
  const courts = useFoodCourts();
  const myCourts = useLocalStorage<string[]>(MY_COURTS_KEY);
  const [picker, setPicker] = useCachedState("orderFoodCourt", ALL);
  // Raycast emits the first item before applying defaultValue. Keep the saved court first
  // for this launch so that event cannot reset the filter or fetch every menu.
  const [initialPicker] = useState(picker);
  const [query, setQuery] = useState(initialSearch);
  const [showingDetail, setShowingDetail] = useShowingDetail();

  const all = courts.data ?? [];
  const courtById = new Map(all.map((c) => [c.id, c]));
  const labels = useMemo(() => courtLabels(all), [courts.data]);
  const mineIds = (myCourts.value ?? []).filter((id) => courtById.has(id));
  const mine = new Set(mineIds);
  const chosen = all.filter((c) => mine.has(c.id));
  const initialCourt = chosen.find((c) => c.id === initialPicker);
  const one = chosen.find((c) => c.id === picker);
  const shown = one ? [one] : chosen;
  const ids = shown.map((c) => c.id);
  const several = shown.length > 1;

  // Both are shown from cache at once and refetched on every launch: counters open and close through the day,
  // and stock and prices change.
  const vendors = useVendors(ids);
  const menus = useCachedPromise(loadMenus, [ids], { keepPreviousData: true, execute: ids.length > 0 });
  const cart = useCart(session);
  const closed = useMemo(() => closedSet(vendors.data), [vendors.data]);
  const inCart = useMemo(() => cartCounts(cart.data), [cart.data]);

  // A restaurant is listed when it has dishes on today's menu.
  const restaurants = useMemo(() => {
    const byVendor = new Map<string, MenuItem[]>();
    for (const i of menus.data ?? []) {
      const k = `${i.foodCourtId}:${i.vendorId}`;
      byVendor.set(k, [...(byVendor.get(k) ?? []), i]);
    }
    return (vendors.data ?? []).flatMap((v): Restaurant[] => {
      const court = courtById.get(v.foodCourtId);
      const items = byVendor.get(`${v.foodCourtId}:${v.id}`) ?? [];
      return court && items.length ? [{ ...v, court, items, categories: topCategories(items) }] : [];
    });
  }, [vendors.data, menus.data, courts.data]);
  // The restaurants you open most come first, like Raycast's own root search.
  const frecency = useFrecencySorting(restaurants, {
    key: (r) => `${r.foodCourtId}:${r.id}`,
    sortUnvisited: (a, b) => rankScore(b) - rankScore(a),
  });

  const q = query.trim();
  const searching = q.length > 0;
  const dishes = useMemo(() => (q ? searchMenu(menus.data ?? [], q, closed) : []), [menus.data, q, closed]);
  // Open restaurants before closed ones, keeping the frecency order within each.
  const ordered = useMemo(() => {
    const list = searching
      ? frecency.data.filter((r) =>
          restaurantMatches(
            r.name,
            [...new Set(r.items.flatMap((i) => [i.itemCategory ?? "", ...(i.cuisineCategory ?? [])]))].join(" "),
            q,
          ),
        )
      : frecency.data;
    return [...list.filter((r) => r.open), ...list.filter((r) => !r.open)];
  }, [frecency.data, searching, q]);

  // Group dishes by restaurant, keeping the best match's restaurant first.
  const dishGroups = useMemo(() => {
    const m = new Map<string, MenuItem[]>();
    for (const d of dishes) {
      const k = `${d.foodCourtId}:${d.vendorId}`;
      m.set(k, [...(m.get(k) ?? []), d]);
    }
    return [...m.values()];
  }, [dishes]);

  const refresh = () => {
    vendors.revalidate();
    menus.revalidate();
    cart.revalidate();
  };
  const error = courts.error ?? vendors.error ?? menus.error;
  const detailShown = showingDetail && (searching ? dishes.length > 0 : ordered.length > 0);
  // Browsing: one section per food court. Searching: one "Restaurants" section for every match.
  const restaurantSections = searching
    ? ordered.length
      ? [{ key: "restaurants", title: "Restaurants", subtitle: undefined as string | undefined, rows: ordered }]
      : []
    : shown
        .map((c) => ({
          key: c.id,
          title: c.title,
          subtitle: c.location,
          rows: ordered.filter((r) => r.court.id === c.id),
        }))
        .filter((s) => s.rows.length);

  async function saveMyCourts(next: string[]) {
    await myCourts.setValue(next);
    if (!next.includes(picker)) setPicker(ALL);
  }

  // First launch: choose food courts before anything else.
  if (!myCourts.isLoading && myCourts.value === undefined && !courts.error) {
    return (
      <ChooseFoodCourts courts={courts.isLoading ? undefined : all} selected={[]} onSave={saveMyCourts} firstRun />
    );
  }

  function courtItem(c: FoodCourtOption) {
    return (
      <List.Dropdown.Item
        key={c.id}
        title={labels.get(c.id) ?? c.title}
        value={c.id}
        icon={c.deliveryOnly ? Icon.Car : Icon.Building}
        keywords={[c.officialName, c.site, c.city]}
      />
    );
  }

  const cartScreen = <CartView navigationTitle="Cart" />;
  const chooseAction = all.length ? (
    <Action.Push
      title="Choose Food Courts"
      icon={Icon.Building}
      shortcut={Keyboard.Shortcut.Common.Edit}
      target={<ChooseFoodCourts courts={all} selected={mineIds} onSave={saveMyCourts} />}
    />
  ) : null;
  const viewCart = (
    <Action.Push
      title="View Cart"
      icon={Icon.Cart}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
      target={cartScreen}
      onPop={cart.revalidate}
    />
  );
  const refreshAction = (
    <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={refresh} />
  );
  const detailsAction = (
    <Action
      title={showingDetail ? "Hide Details" : "Show Details"}
      icon={Icon.Sidebar}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
      onAction={() => setShowingDetail((s) => !s)}
    />
  );
  // Actions every row has, dishes included.
  const accountActions = (
    <ActionPanel.Section>
      <Action.Push title="My Orders" icon={Icon.Receipt} target={<OrdersView navigationTitle="My Orders" />} />
      {chooseAction}
      <LogOutAction />
    </ActionPanel.Section>
  );

  return (
    <List
      searchText={query}
      onSearchTextChange={setQuery}
      filtering={false}
      throttle
      isLoading={courts.isLoading || myCourts.isLoading || vendors.isLoading || menus.isLoading}
      isShowingDetail={detailShown}
      searchBarPlaceholder="Search dishes and restaurants"
      searchBarAccessory={
        chosen.length ? (
          <List.Dropdown
            tooltip="Food Court"
            placeholder="Search food courts"
            defaultValue={one?.id ?? ALL}
            onChange={(id) => {
              if (id === ALL || mine.has(id)) setPicker(id);
            }}
          >
            {initialCourt && courtItem(initialCourt)}
            <List.Dropdown.Item title="All My Food Courts" value={ALL} />
            {chosen.filter((c) => c !== initialCourt).map(courtItem)}
          </List.Dropdown>
        ) : undefined
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Wifi}
          title="Couldn't reach Isthara"
          description={error.message}
          actions={
            <ActionPanel>
              {refreshAction}
              {viewCart}
              {accountActions}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={shown.length ? Icon.MagnifyingGlass : Icon.Building}
          title={
            !shown.length && !courts.isLoading ? "No Food Courts Chosen" : searching ? "No Results" : "No Restaurants"
          }
          actions={
            <ActionPanel>
              {shown.length ? null : chooseAction}
              {viewCart}
              {refreshAction}
              {accountActions}
            </ActionPanel>
          }
        />
      )}

      {restaurantSections.map(({ key, title, subtitle, rows }) => (
        <List.Section key={key} title={title} subtitle={subtitle}>
          {rows.map((r) => {
            const rating = ratingText(r.rating, r.reviewCount);
            const reviews = rating
              ? `${(r.rating ?? 0).toFixed(1)} from ${plural(r.reviewCount ?? 0, "review")}`
              : undefined;
            const menu = <MenuList vendorId={r.id} vendorName={r.name} foodCourtId={r.court.id} />;
            return (
              <List.Item
                key={`${r.court.id}:${r.id}`}
                title={r.name}
                subtitle={detailShown ? undefined : searching && several ? r.court.title : r.categories}
                keywords={[r.categories]}
                accessories={
                  detailShown
                    ? undefined
                    : [
                        ...(r.open ? [] : [{ tag: { value: "Closed", color: Color.SecondaryText } }]),
                        // One decimal and no review count, so the rating keeps one width on every row.
                        {
                          text: { value: rating ? (r.rating ?? 0).toFixed(1) : "–", color: Color.SecondaryText },
                          icon: Icon.Star,
                          tooltip: reviews ?? "No reviews yet",
                        },
                      ]
                }
                detail={
                  <List.Item.Detail
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label title="Restaurant" text={r.name} />
                        <List.Item.Detail.Metadata.Label title="Status" text={r.open ? "Open" : "Closed"} />
                        <List.Item.Detail.Metadata.Label title="Food Court" text={r.court.title} />
                        {r.court.location ? (
                          <List.Item.Detail.Metadata.Label title="Location" text={r.court.location} />
                        ) : null}
                        <List.Item.Detail.Metadata.Separator />
                        <List.Item.Detail.Metadata.Label title="Menu" text={plural(r.items.length, "item")} />
                        {r.categories ? (
                          <List.Item.Detail.Metadata.Label title="Popular Categories" text={r.categories} />
                        ) : null}
                        {reviews ? <List.Item.Detail.Metadata.Label title="Rating" text={reviews} /> : null}
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={
                  <ActionPanel title={r.name}>
                    <ActionPanel.Section>
                      <Action
                        title="Show Menu"
                        icon={Icon.List}
                        onAction={() => {
                          frecency.visitItem(r);
                          push(menu, cart.revalidate);
                        }}
                      />
                      {viewCart}
                      {detailsAction}
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      {refreshAction}
                      <Action
                        title="Reset Ranking"
                        icon={Icon.ArrowCounterClockwise}
                        onAction={() => frecency.resetRanking(r)}
                      />
                    </ActionPanel.Section>
                    {accountActions}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}

      {dishGroups.map((group) => {
        const first = group[0];
        const court = courtById.get(first.foodCourtId);
        return (
          <List.Section
            key={`${first.foodCourtId}:${first.vendorId}`}
            title={clean(first.vendorName) || titleCase(first.itemCategory)}
            subtitle={several ? court?.title : undefined}
          >
            {group.map((item) => (
              <MenuItemRow
                key={`${item.foodCourtId}:${item.id}`}
                item={item}
                showVendor={false}
                showingDetail={detailShown}
                onAdd={async (options) => {
                  await addToCart(session, item.foodCourtId, item, options, () => push(cartScreen, cart.revalidate));
                  cart.revalidate();
                }}
                onToggleDetail={() => setShowingDetail((s) => !s)}
                onRefresh={refresh}
                closed={closed.has(item.vendorId)}
                inCart={inCart.get(item.id) ?? 0}
                viewCart={viewCart}
                extraActions={accountActions}
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
