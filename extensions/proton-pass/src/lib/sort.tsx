import { Action, ActionPanel, Icon, List, getPreferenceValues } from "@raycast/api";
import { useFrecencySorting } from "@raycast/utils";
import { compareFolders, FolderEntry, folderEntryValue, FolderSortOrder } from "./folders";
import { itemKey } from "./format";
import { platformShortcut } from "./shortcuts";
import { Item, Vault } from "./types";

export type SortOrder = "mostUsed" | "recentlyUsed" | "name" | "modified" | "created";
export type VaultSortOrder = "name" | "itemCount" | "mostUsed";

const SORT_ORDERS: SortOrder[] = ["mostUsed", "recentlyUsed", "name", "modified", "created"];
const VAULT_SORT_ORDERS: VaultSortOrder[] = ["name", "itemCount", "mostUsed"];
const FOLDER_SORT_ORDERS: FolderSortOrder[] = ["name", "itemCount", "mostUsed"];

/** The order item lists open with, from the Sort items by preference of Browse Items or Get TOTP Code. */
export function preferredSortOrder(): SortOrder {
  const value = getPreferenceValues<Preferences.SearchItems | Preferences.GetTotp>().sortBy;
  return SORT_ORDERS.find((order) => order === value) ?? "mostUsed";
}

/** The order Browse Items shows the vaults in, from its Sort vaults by preference. */
export function preferredVaultSortOrder(): VaultSortOrder {
  const value = getPreferenceValues<Preferences.SearchItems>().sortVaultsBy;
  return VAULT_SORT_ORDERS.find((order) => order === value) ?? "name";
}

/** The order Browse Items shows the folders in, from its Sort folders by preference: by name, as before it existed. */
export function preferredFolderSortOrder(): FolderSortOrder {
  const value = getPreferenceValues<Preferences.SearchItems>().sortFoldersBy;
  return FOLDER_SORT_ORDERS.find((order) => order === value) ?? "name";
}

/**
 * An order chosen in a window, with Sort by or Sort Folders by, for the lists opened from it: each open list follows
 * a change made in another, those underneath included, until the window closes.
 */
export interface SortChoice<T> {
  get(): T;
  set(order: T): void;
  subscribe(listener: () => void): () => void;
}

export function createSortChoice<T>(initial: T): SortChoice<T> {
  let order = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => order,
    set(next) {
      order = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function compareNames(a: Item, b: Item): number {
  return a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true });
}

/** Newest first. Items without a time, e.g. saved by an earlier version until the next refresh, come last, by name. */
function compareTimes(timeOf: (item: Item) => number) {
  return (a: Item, b: Item) => timeOf(b) - timeOf(a) || compareNames(a, b);
}

const timeOfDate = (date: string | undefined) => Date.parse(date ?? "") || 0;

/**
 * When each item was last used in Raycast, by item key (see itemKey), in milliseconds: kept on this Mac, under
 * LAST_USES_KEY, for Recently Used. Proton Pass doesn't hear of these uses.
 */
export type LastUses = Record<string, number>;

/** Where the extension's commands keep LastUses, shared by Browse Items and Get TOTP Code as Most Used is. */
export const LAST_USES_KEY = "item-last-uses";

/** The uses, with the item used now. */
export function withUse(uses: LastUses, item: Item): LastUses {
  return { ...uses, [itemKey(item)]: Date.now() };
}

/**
 * Items in the given order. Most Used is Raycast's frecency sorting, which only the list knows, so it's given here
 * already sorted. Recently Used goes by the item's last use, in Proton Pass or in Raycast, whichever came last.
 */
export function sortItems<T extends Item>(items: T[], order: SortOrder, mostUsed: T[], lastUses: LastUses = {}): T[] {
  if (order === "mostUsed") return mostUsed;
  if (order === "name") return [...items].sort(compareNames);
  if (order === "recentlyUsed") {
    return [...items].sort(compareTimes((item) => Math.max(timeOfDate(item.lastUsedAt), lastUses[itemKey(item)] ?? 0)));
  }
  const date = order === "modified" ? (item: Item) => item.modifiedAt : (item: Item) => item.createdAt;
  return [...items].sort(compareTimes((item) => timeOfDate(date(item))));
}

/** The items pinned in Proton Pass, and the others, each in the order given. */
export function splitPinned<T extends Item>(items: T[]): { pinned: T[]; others: T[] } {
  return { pinned: items.filter((item) => item.pinned), others: items.filter((item) => !item.pinned) };
}

/** The items pinned in Proton Pass first, each part in the order given. */
export function pinnedFirst<T extends Item>(items: T[]): T[] {
  const { pinned, others } = splitPinned(items);
  return [...pinned, ...others];
}

function compareVaultNames(a: Vault, b: Vault): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
}

/** The vaults opened most from Raycast first, from the vault list or a vault menu, then the others by name. */
export function useVaultFrecency<T extends Vault>(vaults: T[]) {
  return useFrecencySorting(vaults, {
    key: (vault) => vault.shareId,
    namespace: "vaults",
    sortUnvisited: compareVaultNames,
  });
}

/** The folders opened most from Raycast first, then the others by name. */
export function useFolderFrecency<T extends FolderEntry>(folders: T[]) {
  return useFrecencySorting(folders, {
    key: folderEntryValue,
    namespace: "folders",
    sortUnvisited: compareFolders,
  });
}

/**
 * Vaults in the given order, Most Used given already sorted as for items. Item Count puts the vaults with the most
 * items first, and those not counted yet last.
 */
export function sortVaults<T extends Vault>(
  vaults: T[],
  order: VaultSortOrder,
  countOf: (vault: T) => number | undefined,
  mostUsed: T[],
): T[] {
  if (order === "mostUsed") return mostUsed;
  if (order === "name") return [...vaults].sort(compareVaultNames);
  return [...vaults].sort((a, b) => (countOf(b) ?? -1) - (countOf(a) ?? -1) || compareVaultNames(a, b));
}

/** Named as in the Sort items by preference, the current order checked. */
export function SortByMenu({ value, onChange }: { value: SortOrder; onChange: (order: SortOrder) => void }) {
  const icon = (order: SortOrder) => (order === value ? Icon.CheckCircle : Icon.Circle);
  return (
    <ActionPanel.Submenu title="Sort by" icon={Icon.NumberList} shortcut={platformShortcut(["cmd", "shift"], "s")}>
      <Action title="Most Used" icon={icon("mostUsed")} onAction={() => onChange("mostUsed")} />
      <Action title="Recently Used" icon={icon("recentlyUsed")} onAction={() => onChange("recentlyUsed")} />
      <Action title="Name" icon={icon("name")} onAction={() => onChange("name")} />
      <Action title="Last Modified" icon={icon("modified")} onAction={() => onChange("modified")} />
      <Action title="Date Created" icon={icon("created")} onAction={() => onChange("created")} />
    </ActionPanel.Submenu>
  );
}

/** As SortByMenu, in the search bar of an item list that has no other menu there, e.g. an opened folder. */
export function SortItemsByDropdown({ value, onChange }: { value: SortOrder; onChange: (order: SortOrder) => void }) {
  return (
    <List.Dropdown tooltip="Sort Items" value={value} onChange={(order) => onChange(order as SortOrder)}>
      <List.Dropdown.Item title="Sort by Most Used" value="mostUsed" icon={Icon.NumberList} />
      <List.Dropdown.Item title="Sort by Recently Used" value="recentlyUsed" icon={Icon.NumberList} />
      <List.Dropdown.Item title="Sort by Name" value="name" icon={Icon.NumberList} />
      <List.Dropdown.Item title="Sort by Last Modified" value="modified" icon={Icon.NumberList} />
      <List.Dropdown.Item title="Sort by Date Created" value="created" icon={Icon.NumberList} />
    </List.Dropdown>
  );
}

/** List Vaults' search bar menu, which the vault list has free since it shows every vault. */
export function SortVaultsByDropdown({
  value,
  onChange,
}: {
  value: VaultSortOrder;
  onChange: (order: VaultSortOrder) => void;
}) {
  return (
    <List.Dropdown tooltip="Sort Vaults" value={value} onChange={(order) => onChange(order as VaultSortOrder)}>
      <List.Dropdown.Item title="Sort by Name" value="name" icon={Icon.NumberList} />
      <List.Dropdown.Item title="Sort by Item Count" value="itemCount" icon={Icon.NumberList} />
      <List.Dropdown.Item title="Sort by Most Used" value="mostUsed" icon={Icon.NumberList} />
    </List.Dropdown>
  );
}

/** As SortByMenu, for the vault list, named as in the Sort vaults by preference. */
export function SortVaultsByMenu({
  value,
  onChange,
}: {
  value: VaultSortOrder;
  onChange: (order: VaultSortOrder) => void;
}) {
  const icon = (order: VaultSortOrder) => (order === value ? Icon.CheckCircle : Icon.Circle);
  return (
    <ActionPanel.Submenu title="Sort by" icon={Icon.NumberList} shortcut={platformShortcut(["cmd", "shift"], "s")}>
      <Action title="Name" icon={icon("name")} onAction={() => onChange("name")} />
      <Action title="Item Count" icon={icon("itemCount")} onAction={() => onChange("itemCount")} />
      <Action title="Most Used" icon={icon("mostUsed")} onAction={() => onChange("mostUsed")} />
    </ActionPanel.Submenu>
  );
}

/** On a folder, as SortByMenu on an item: named as in the Sort folders by preference, the current order checked. */
export function SortFoldersByMenu({
  value,
  onChange,
}: {
  value: FolderSortOrder;
  onChange: (order: FolderSortOrder) => void;
}) {
  const icon = (order: FolderSortOrder) => (order === value ? Icon.CheckCircle : Icon.Circle);
  return (
    <ActionPanel.Submenu
      title="Sort Folders by"
      icon={Icon.NumberList}
      shortcut={platformShortcut(["cmd", "shift"], "s")}
    >
      <Action title="Name" icon={icon("name")} onAction={() => onChange("name")} />
      <Action title="Item Count" icon={icon("itemCount")} onAction={() => onChange("itemCount")} />
      <Action title="Most Used" icon={icon("mostUsed")} onAction={() => onChange("mostUsed")} />
    </ActionPanel.Submenu>
  );
}
