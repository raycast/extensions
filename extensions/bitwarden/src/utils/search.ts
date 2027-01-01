import { Icon } from "@raycast/api";
import createVaultSearch from "./fastSearch";
import { useMemo, useState } from "react";
import { URL } from "url";
import { ITEM_TYPE_TO_LABEL } from "~/constants/labels";
import { Item } from "~/types/vault";

export function faviconUrl(url: string): string {
  try {
    const domain = new URL(url).hostname;
    return `https://icons.bitwarden.net/${domain}/icon.png`;
  } catch (err) {
    return Icon.Globe;
  }
}

export function itemKeys(item: Item): string[] {
  return [
    item.name,
    ITEM_TYPE_TO_LABEL[item.type],
    item.login?.username,
    ...(item.login?.uris ?? []).map((entry) => entry.uri),
    item.card?.brand,
    item.card?.number,
  ].filter((value): value is string => !!value);
}

export function useVaultSearch(items: Item[], folderId: Nullable<string>) {
  const pageSize = 40;
  const [page, setPage] = useState({ text: "", limit: pageSize, folderId });
  const search = useMemo(() => createVaultSearch(items, itemKeys), [items]);
  const filteredItems = useMemo(() => search(page.text), [search, page.text]);
  const limit = page.folderId === folderId ? page.limit : pageSize;
  const pagination = {
    pageSize,
    hasMore: filteredItems.length > limit,
    onLoadMore() {
      setPage((prev) => (prev !== page ? prev : { text: page.text, limit: limit + pageSize, folderId }));
    },
  };
  function setSearchText(text: string) {
    setPage((prev) => (prev.text === text ? prev : { text, limit: pageSize, folderId }));
  }
  return { setSearchText, filteredItems, limit, pagination };
}
