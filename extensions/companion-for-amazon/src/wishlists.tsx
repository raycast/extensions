import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import { getWishlist } from "./lib/amazon";
import { ProductView } from "./lib/product-view";
import { productUrl, storeUrl, type Store } from "./lib/stores";
import { AddToCartActions, OpenInSafari, ProblemView, StoreSubmenu, isBlocking, reportStale, useStore } from "./lib/ui";

export default function Wishlists() {
  const [store, setStore] = useStore();
  const [listId, setListId] = useState("");
  const [lists, setLists] = useCachedState<{ id: string; name: string }[]>(`wishlists-${store.id}`, []);
  const { data, error, isLoading, pagination, revalidate } = useCachedPromise(
    (s: Store, id: string) =>
      async ({ cursor }: { page: number; cursor?: string }) => {
        const page = await getWishlist(s, id || undefined, cursor);
        if (page.lists.length > 0) setLists(page.lists);
        // Stop when there are no new items, in case Amazon keeps returning the same next link.
        const hasMore = Boolean(page.nextUrl) && page.nextUrl !== cursor && page.items.length > 0;
        return { data: page.items, hasMore, cursor: page.nextUrl };
      },
    [store, listId],
    { onError: reportStale },
  );
  const blocked = error && (isBlocking(error) || !data?.length);
  const changeStore = (id: string) => {
    setListId("");
    setStore(id);
  };
  const common = (
    <>
      <OpenInSafari title="Open List in Safari" url={storeUrl(store, `/hz/wishlist/ls${listId ? `/${listId}` : ""}`)} />
      <StoreSubmenu store={store} onChange={changeStore} />
    </>
  );
  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder={`Filter wishlist on amazon.${store.id}`}
      searchBarAccessory={
        <List.Dropdown tooltip="List" value={listId} onChange={setListId}>
          <List.Dropdown.Item value="" title="Default List" />
          {lists.map((l) => (
            <List.Dropdown.Item key={l.id} value={l.id} title={l.name} />
          ))}
        </List.Dropdown>
      }
    >
      {blocked ? (
        <ProblemView error={error} store={store} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Heart}
          title={isLoading ? "Loading wishlist…" : lists.length === 0 ? "No wishlist yet" : "No items in this list"}
          description={
            !isLoading && lists.length === 0 ? "Create a list on Amazon and it will show up here." : undefined
          }
          actions={<ActionPanel>{common}</ActionPanel>}
        />
      )}
      {!blocked &&
        data?.map((item, index) => (
          <List.Item
            key={`${item.asin ?? item.title}-${index}`}
            title={item.title}
            icon={item.image ?? Icon.Heart}
            accessories={item.price ? [{ text: item.price }] : []}
            actions={
              <ActionPanel>
                {item.asin && (
                  <>
                    <Action.Push
                      title="View Product"
                      icon={Icon.Eye}
                      target={<ProductView store={store} asin={item.asin} title={item.title} />}
                    />
                    <AddToCartActions store={store} asin={item.asin} />
                    <OpenInSafari url={productUrl(store, item.asin)} />
                  </>
                )}
                {common}
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}
