import { Action, ActionPanel, Color, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { ReactNode, useMemo, useState } from "react";
import { useCart, useFoodCourts, useMenu, useShowingDetail, useVendors } from "../lib/hooks";
import {
  Availability,
  availability,
  clean,
  isVeg,
  itemPrice,
  mealTags,
  plural,
  rankScore,
  ratingText,
  readyToServe,
  rupees,
  safeImage,
  titleCase,
  vegLabel,
} from "../lib/format";
import { addToCart } from "../lib/order";
import { ChoiceGroup, choiceGroups, choiceTitle } from "../lib/options";
import { Cart, MenuItem, OrderedOption } from "../lib/types";
import { closedSet } from "../lib/vendors";
import { CartView } from "./CartView";
import { useAuth } from "./Authenticated";

type Filter = "all" | "available" | "ready" | "veg" | "nonveg" | "BREAKFAST" | "LUNCH" | "SNACKS" | "DINNER" | "top";

type Props = {
  /** Show one restaurant only (pushed from Order Food). */
  vendorId?: string;
  vendorName?: string;
  foodCourtId: string;
};

/** How many of each dish the cart holds, whatever options they were added with. */
export function cartCounts(cart: Cart | null | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of cart?.itemsList ?? []) m.set(l.itemId, (m.get(l.itemId) ?? 0) + l.itemQuantity);
  return m;
}

/** One restaurant's menu, grouped by category, with item details. */
export function MenuList({ vendorId, vendorName, foodCourtId }: Props) {
  const { session } = useAuth();
  const { push } = useNavigation();
  const courts = useFoodCourts();
  const menu = useMenu(foodCourtId);
  const vendors = useVendors([foodCourtId]);
  const cart = useCart(session);
  const [filter, setFilter] = useState<Filter>("all");
  const [showingDetail, setShowingDetail] = useShowingDetail();
  const court = courts.data?.find((c) => c.id === foodCourtId);
  // Delivery orders need an address and a different checkout that isn't mapped yet, so that food court is browse-only.
  const canOrder = !court?.deliveryOnly;
  const closed = useMemo(() => closedSet(vendors.data), [vendors.data]);
  const inCart = useMemo(() => cartCounts(cart.data), [cart.data]);

  const sections = useMemo(() => {
    const items = (menu.data ?? [])
      .filter((i) => (vendorId ? i.vendorId === vendorId : true))
      .filter((i) => matches(i, filter, canOrder, closed));
    const groups = new Map<string, MenuItem[]>();
    for (const i of items) {
      // One restaurant: group by category. Whole food court: group by restaurant.
      const key = vendorId ? titleCase(i.itemCategory) || "Other" : clean(i.vendorName) || "Other";
      groups.set(key, [...(groups.get(key) ?? []), i]);
    }
    const sorted = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [, list] of sorted) {
      list.sort((a, b) =>
        filter === "top" ? rankScore(b) - rankScore(a) : clean(a.name).localeCompare(clean(b.name)),
      );
    }
    if (filter === "top") {
      const all = sorted
        .flatMap(([, l]) => l)
        .sort((a, b) => rankScore(b) - rankScore(a))
        .slice(0, 40);
      return [["Best Rated", all]] as [string, MenuItem[]][];
    }
    return sorted;
  }, [menu.data, vendorId, filter, canOrder, closed]);

  const courtName = court?.title ?? "Isthara";
  const count = sections.reduce((n, [, l]) => n + l.length, 0);
  const refresh = () => {
    menu.revalidate();
    vendors.revalidate();
  };
  const viewCart = (
    <Action.Push
      title="View Cart"
      icon={Icon.Cart}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
      target={<CartView navigationTitle="Cart" />}
      onPop={cart.revalidate}
    />
  );

  return (
    <List
      isLoading={menu.isLoading || vendors.isLoading}
      isShowingDetail={showingDetail && count > 0}
      filtering={{ keepSectionOrder: true }}
      navigationTitle={vendorName ? clean(vendorName) : courtName}
      searchBarPlaceholder={vendorName ? `Search ${clean(vendorName)}` : `Search ${courtName}`}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" value={filter} onChange={(v) => setFilter(v as Filter)}>
          <List.Dropdown.Item title="All Items" value="all" />
          <List.Dropdown.Item title="Orderable Now" value="available" />
          <List.Dropdown.Item title="Ready to Serve" value="ready" />
          <List.Dropdown.Item title="Best Rated" value="top" />
          <List.Dropdown.Section title="Type">
            <List.Dropdown.Item title="Veg" value="veg" />
            <List.Dropdown.Item title="Non-Veg" value="nonveg" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Meal">
            <List.Dropdown.Item title="Breakfast" value="BREAKFAST" />
            <List.Dropdown.Item title="Lunch" value="LUNCH" />
            <List.Dropdown.Item title="Snacks" value="SNACKS" />
            <List.Dropdown.Item title="Dinner" value="DINNER" />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={menu.error ? Icon.Wifi : Icon.MagnifyingGlass}
        title={menu.error ? "Couldn't load the menu" : "No items found"}
        description={menu.error?.message}
        actions={
          <ActionPanel>
            {menu.error ? (
              <Action
                title="Refresh Menu"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refresh}
              />
            ) : null}
            {filter !== "all" ? (
              <Action title="Show All Items" icon={Icon.List} onAction={() => setFilter("all")} />
            ) : null}
            {viewCart}
          </ActionPanel>
        }
      />
      {sections.map(([title, items]) => (
        <List.Section key={title} title={title} subtitle={`${items.length}`}>
          {items.map((item) => (
            <MenuItemRow
              key={item.id}
              item={item}
              showVendor={!vendorId}
              showSubtitle={filter === "top"}
              inOneRestaurant={Boolean(vendorId)}
              showingDetail={showingDetail}
              onAdd={async (options) => {
                await addToCart(session, foodCourtId, item, options, () =>
                  push(<CartView navigationTitle="Cart" />, cart.revalidate),
                );
                cart.revalidate();
              }}
              onToggleDetail={() => setShowingDetail((v) => !v)}
              onRefresh={refresh}
              canOrder={canOrder}
              closed={closed.has(item.vendorId)}
              inCart={inCart.get(item.id) ?? 0}
              viewCart={viewCart}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

function matches(i: MenuItem, f: Filter, canOrder: boolean, closed: Set<string>): boolean {
  switch (f) {
    case "available":
      return orderability(i, canOrder, closed.has(i.vendorId)).orderable;
    case "ready":
      return readyToServe(i);
    case "veg":
      return isVeg(i);
    case "nonveg":
      return !isVeg(i);
    case "BREAKFAST":
    case "LUNCH":
    case "SNACKS":
    case "DINNER":
      return (i.mealCategory ?? []).includes(f);
    default:
      return true;
  }
}

export type RowProps = {
  item: MenuItem;
  showVendor: boolean;
  /** False when the section header already names the category or restaurant. */
  showSubtitle?: boolean;
  /** True inside one restaurant's menu, where the detail pane needn't name the restaurant again. */
  inOneRestaurant?: boolean;
  showingDetail: boolean;
  /** Called with the picked options for a dish that has them. */
  onAdd: (options?: OrderedOption[]) => void;
  onToggleDetail: () => void;
  onRefresh: () => void;
  /** False for the delivery-only food court, which this extension can't order from. */
  canOrder: boolean;
  /** The dish's restaurant isn't taking orders right now. */
  closed: boolean;
  /** How many of this dish are in the cart. */
  inCart: number;
  viewCart: ReactNode;
  /** More actions from the screen showing this row, such as My Orders. */
  extraActions?: ReactNode;
};

export function MenuItemRow({
  item,
  showVendor,
  showSubtitle = true,
  inOneRestaurant = false,
  showingDetail,
  onAdd,
  onToggleDetail,
  onRefresh,
  canOrder,
  closed,
  inCart,
  viewCart,
  extraActions,
}: RowProps) {
  const groups = choiceGroups(item);
  const avail = orderability(item, canOrder, closed);
  const price = itemPrice(item);
  const rating = ratingText(item.rating, item.reviewCount);
  const name = clean(item.name);
  // The rating sits in the subtitle so the price is the one column at the right edge of every row.
  const where = showSubtitle ? (showVendor ? clean(item.vendorName) : titleCase(item.itemCategory)) : "";
  const subtitle = [where, rating].filter(Boolean).join(" · ") || undefined;

  // With the detail pane open the accessories move into it, as Raycast recommends.
  const accessories: List.Item.Accessory[] = showingDetail
    ? []
    : [
        ...(avail.orderable ? [] : [{ tag: { value: avail.label ?? "Unavailable", color: Color.SecondaryText } }]),
        ...(inCart ? [{ icon: Icon.Cart, text: `${inCart}`, tooltip: `${inCart} in your cart` }] : []),
        { text: rupees(price) },
      ];

  return (
    <List.Item
      title={name}
      subtitle={showingDetail ? undefined : subtitle}
      keywords={[
        vegLabel(item),
        clean(item.vendorName),
        item.itemCategory ?? "",
        ...(item.cuisineCategory ?? []),
        ...(item.subCategoryMenuItem ?? []),
      ].filter(Boolean)}
      accessories={accessories}
      detail={<MenuItemDetail item={item} avail={avail} inCart={inCart} showVendor={!inOneRestaurant} />}
      actions={
        <ActionPanel title={name}>
          <ActionPanel.Section>
            {!avail.orderable ? null : groups.length ? (
              <ActionPanel.Submenu title="Add to Cart…" icon={Icon.PlusCircle}>
                {optionLevel(groups, 0, [], onAdd)}
              </ActionPanel.Submenu>
            ) : (
              <Action title="Add to Cart" icon={Icon.PlusCircle} onAction={() => onAdd()} />
            )}
            {viewCart}
            <Action
              title={showingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
              onAction={onToggleDetail}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Refresh Menu"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRefresh}
            />
          </ActionPanel.Section>
          {extraActions}
        </ActionPanel>
      }
    />
  );
}

/** Whether this extension can add the dish: restaurant open, in stock today, not from the delivery-only food court,
 * and with options the action panel can offer. */
export function orderability(item: MenuItem, canOrder: boolean, closed = false): Availability {
  if (!canOrder) return { orderable: false, label: "Order in the App" };
  if (closed) return { orderable: false, label: "Closed" };
  if (!pickableInMenu(choiceGroups(item))) return { orderable: false, label: "Order in the App" };
  return availability(item);
}

// Almost every dish with options has one choice per group, like a radio button: Peri Peri or Salted,
// 100 g or 150 g. Raycast's action panel has no checkboxes, so a group is a submenu and picking one choice moves to
// the next group; the last pick adds the dish. A group allowing several choices can't be shown that way.
const MAX_COMBINATIONS = 60;

function pickableInMenu(groups: ChoiceGroup[]): boolean {
  return (
    groups.every((g) => g.max === 1) &&
    groups.reduce((n, g) => n * (g.choices.length + (g.required ? 0 : 1)), 1) <= MAX_COMBINATIONS
  );
}

function optionLevel(
  groups: ChoiceGroup[],
  index: number,
  picked: OrderedOption[],
  onAdd: (options: OrderedOption[]) => void,
): ReactNode {
  const group = groups[index];
  const last = index === groups.length - 1;
  // The default first, so pressing Enter through the menus adds the dish the usual way. An optional group without
  // a default starts with None, so Enter never adds a paid extra by accident.
  const choices = [...group.choices].sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  const options = choices.map((c) => ({ key: c.id, title: choiceTitle(c), next: [...picked, c.raw] }));
  const none = { key: "none", title: "None", next: picked };
  const entries = group.required
    ? options
    : group.choices.some((c) => c.isDefault)
      ? [...options, none]
      : [none, ...options];
  // In a second group, the header repeats what was picked so far: "Salted · Quantity".
  const soFar = picked.map((o) => clean(o.name)).join(", ");
  return (
    <ActionPanel.Section title={soFar ? `${soFar} · ${group.name}` : group.name}>
      {entries.map((e) =>
        last ? (
          <Action key={e.key} title={e.title} icon={Icon.PlusCircle} onAction={() => onAdd(e.next)} />
        ) : (
          <ActionPanel.Submenu key={e.key} title={`${e.title}…`} icon={Icon.ChevronRight}>
            {optionLevel(groups, index + 1, e.next, onAdd)}
          </ActionPanel.Submenu>
        ),
      )}
    </ActionPanel.Section>
  );
}

function MenuItemDetail({
  item,
  avail,
  inCart,
  showVendor,
}: {
  item: MenuItem;
  avail: Availability;
  inCart: number;
  /** False inside one restaurant's menu, where the title already names it. */
  showVendor: boolean;
}) {
  const img = safeImage(item.itemImageUrl);
  const stars = item.reviewCount
    ? `${(item.rating ?? 0).toFixed(1)} from ${plural(item.reviewCount, "review")}`
    : "No reviews yet";
  const markdown = [
    img ? `![${clean(item.name)}](${img}?raycast-height=190)` : "",
    `## ${clean(item.name)}`,
    clean(item.description),
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Price" text={`${rupees(itemPrice(item))} incl. tax`} />
          {showVendor ? <List.Item.Detail.Metadata.Label title="Restaurant" text={clean(item.vendorName)} /> : null}
          <List.Item.Detail.Metadata.Label title="Type" text={vegLabel(item)} />
          {avail.orderable ? null : (
            <List.Item.Detail.Metadata.Label title="Availability" text={avail.label ?? "Unavailable"} />
          )}
          <List.Item.Detail.Metadata.Label
            title="Serving"
            text={readyToServe(item) ? "Ready to Serve" : "Made to Order"}
          />
          <List.Item.Detail.Metadata.Label title="Rating" text={stars} />
          {inCart ? <List.Item.Detail.Metadata.Label title="In Cart" text={`${inCart}`} /> : null}
          <List.Item.Detail.Metadata.Separator />
          {item.itemCategory ? (
            <List.Item.Detail.Metadata.Label title="Category" text={titleCase(item.itemCategory)} />
          ) : null}
          {item.cuisineCategory?.length ? (
            <List.Item.Detail.Metadata.Label title="Cuisine" text={item.cuisineCategory.map(titleCase).join(", ")} />
          ) : null}
          {mealTags(item) ? <List.Item.Detail.Metadata.Label title="Meals" text={mealTags(item)} /> : null}
          {choiceGroups(item).map((g) => (
            <List.Item.Detail.Metadata.Label key={g.id} title={g.name} text={g.choices.map(choiceTitle).join(" · ")} />
          ))}
          {item.packagingCharge ? (
            <List.Item.Detail.Metadata.Label title="Packaging" text={rupees(item.packagingCharge)} />
          ) : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
