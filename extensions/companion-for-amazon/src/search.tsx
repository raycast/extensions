import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  LaunchProps,
  List,
  environment,
  getPreferenceValues,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import CartCommand from "./cart";
import { searchPath, searchProducts, suggestions, type SortKey } from "./lib/amazon";
import { SECTIONS } from "./lib/areas";
import { cardFiles } from "./lib/card-files";
import { OrderList, OrderView } from "./lib/order-list";
import { findAsin, findOrderId, isSafeForSuggestions, largeImage, mergeProducts, type Product } from "./lib/parsers";
import { previewMarkdown, shownPrice } from "./lib/product-markdown";
import { ProductView } from "./lib/product-view";
import { currentSafariUrl } from "./lib/safari";
import { productUrl, storeFromUrl, storeUrl, type Store } from "./lib/stores";
import {
  AddToCartActions,
  InvoiceActions,
  OpenInSafari,
  ProblemView,
  StoreDropdown,
  isBlocking,
  pickFromClipboard,
  reportStale,
  useStore,
} from "./lib/ui";
import Wishlists from "./wishlists";

const SORTS: { key: SortKey; title: string }[] = [
  { key: "relevance", title: "Relevance" },
  { key: "price-asc", title: "Price: Low to High" },
  { key: "price-desc", title: "Price: High to Low" },
  { key: "reviews", title: "Customer Reviews" },
  { key: "newest", title: "Newest" },
];

const SHORTCUTS = [
  { title: "Orders", icon: Icon.Box, keywords: ["package", "delivery", "tracking"], target: <OrderList /> },
  { title: "Invoices", icon: Icon.Receipt, keywords: ["pdf", "receipt"], target: <OrderList invoiceMode /> },
  { title: "Cart", icon: Icon.Cart, keywords: ["basket", "checkout"], target: <CartCommand /> },
  { title: "Wishlists", icon: Icon.Heart, keywords: ["list", "saved"], target: <Wishlists /> },
];

const matches = (query: string, title: string, keywords: string[] = []) =>
  query.length >= 2 &&
  [...title.split(/\s+/), title, ...keywords].some((word) => word.toLowerCase().startsWith(query.toLowerCase()));

/** Is an Amazon product open in the front Safari tab? Any other URL is discarded. */
async function detectTab(): Promise<{ asin: string; store: Store } | undefined> {
  const url = (await currentSafariUrl()) ?? "";
  const store = storeFromUrl(url);
  const asin = findAsin(url);
  return store && asin ? { asin, store } : undefined;
}

function useSuggestions(store: Store, query: string) {
  const abortable = useRef<AbortController>(null);
  return usePromise(
    async (s: Store, q: string) => (isSafeForSuggestions(q) ? suggestions(s, q, abortable.current?.signal) : []),
    [store, query],
    { abortable, onError: () => undefined },
  );
}

/** Newest first, without duplicates */
const addRecent = (q: string) => (old: string[]) => [q, ...old.filter((r) => r !== q)].slice(0, 15);

export default function Amazon({ fallbackText }: LaunchProps) {
  const [store, setStore] = useStore();
  const [text, setText] = useState(fallbackText ?? "");
  const [recent, setRecent] = useCachedState<string[]>("recent-searches", []);
  const { push } = useNavigation();
  const { data: openTab } = usePromise(detectTab, [], { onError: () => undefined });
  const query = text.trim();
  const asin = findAsin(query);
  const orderId = asin ? undefined : findOrderId(query);
  const { data, isLoading } = useSuggestions(store, asin || orderId ? "" : query);

  const openClipboard = async () => {
    const picked = await pickFromClipboard();
    if (picked?.asin) push(<ProductView store={picked.store ?? store} asin={picked.asin} />);
    else if (picked?.orderId) push(<OrderView store={store} orderId={picked.orderId} />);
  };

  const remember = (q: string) => setRecent(addRecent(q));

  const queryItem = (q: string, icon: Icon, options: { title?: string; extra?: React.ReactNode } = {}) => (
    <List.Item
      key={`query-${q}`}
      title={options.title ?? q}
      icon={icon}
      actions={
        <ActionPanel>
          <Action.Push
            title="Search Products"
            icon={Icon.MagnifyingGlass}
            target={<Results store={store} query={q} />}
            onPush={() => remember(q)}
          />
          <OpenInSafari url={storeUrl(store, searchPath(q))} />
          <Action
            title="Edit Search"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            onAction={() => setText(q)}
          />
          {options.extra}
        </ActionPanel>
      }
    />
  );

  const productItem = (id: string, productStore: Store, source?: string) => (
    <List.Item
      key={`product-${id}`}
      title={source ? "View Product" : `View Product ${id}`}
      subtitle={source}
      icon={{ source: Icon.Box, tintColor: Color.Orange }}
      accessories={[{ text: `amazon.${productStore.id}`, icon: productStore.flag }]}
      actions={
        <ActionPanel>
          <Action.Push title="View Product" icon={Icon.Eye} target={<ProductView store={productStore} asin={id} />} />
          <AddToCartActions store={productStore} asin={id} />
          <OpenInSafari url={productUrl(productStore, id)} />
        </ActionPanel>
      }
    />
  );

  const orderItem = (id: string, source?: string) => (
    <List.Item
      key={`order-${id}`}
      title={`Order ${id}`}
      subtitle={source}
      icon={{ source: Icon.Receipt, tintColor: Color.Orange }}
      actions={
        <ActionPanel>
          <Action.Push title="View Order" icon={Icon.Eye} target={<OrderView store={store} orderId={id} />} />
          <InvoiceActions store={store} order={{ id, invoiceUrls: [] }} />
        </ActionPanel>
      }
    />
  );

  const shortcutItem = (s: (typeof SHORTCUTS)[number]) => (
    <List.Item
      key={`shortcut-${s.title}`}
      title={s.title}
      icon={s.icon}
      actions={
        <ActionPanel>
          <Action.Push title="Open" icon={Icon.ArrowRight} target={s.target} />
        </ActionPanel>
      }
    />
  );

  const shortcuts = SHORTCUTS.filter((s) => matches(query, s.title, s.keywords));
  // The user's own recent searches come before Amazon's suggestions.
  const known = recent.filter((q) => q.toLowerCase().includes(query.toLowerCase())).slice(0, 3);
  const areas = SECTIONS.flatMap((s) => s.pages).filter((p) => matches(query, p.title, p.keywords));

  return (
    <List
      isLoading={isLoading}
      searchText={text}
      onSearchTextChange={setText}
      filtering={false}
      throttle
      searchBarPlaceholder="Product, link, order number, or page"
      searchBarAccessory={<StoreDropdown store={store} onChange={setStore} />}
    >
      {asin ? (
        productItem(asin, storeFromUrl(query) ?? store)
      ) : orderId ? (
        orderItem(orderId)
      ) : query ? (
        <>
          {queryItem(query, Icon.MagnifyingGlass, { title: `Search for “${query}”` })}
          {shortcuts.length + areas.length > 0 && (
            <List.Section title="Pages">
              {shortcuts.map(shortcutItem)}
              {areas.map((page) => (
                <List.Item
                  key={`area-${page.path}`}
                  title={page.title}
                  icon={page.icon}
                  accessories={[{ text: "in Safari" }]}
                  actions={
                    <ActionPanel>
                      <OpenInSafari url={storeUrl(store, page.path)} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          )}
          <List.Section title="Suggestions">
            {[...new Set([...known, ...(data ?? [])])]
              .filter((s) => s !== query)
              .map((s) => queryItem(s, known.includes(s) ? Icon.Clock : Icon.MagnifyingGlass))}
          </List.Section>
        </>
      ) : (
        <>
          {openTab && (
            <List.Section title="Open in Safari">
              {productItem(openTab.asin, openTab.store, "from the current tab")}
            </List.Section>
          )}
          <List.Section title="Quick Access">
            {SHORTCUTS.map(shortcutItem)}
            <List.Item
              title="Open Copied Link or Order Number"
              icon={Icon.Clipboard}
              actions={
                <ActionPanel>
                  <Action title="Read Clipboard and Open" icon={Icon.Clipboard} onAction={openClipboard} />
                </ActionPanel>
              }
            />
          </List.Section>
          <List.Section title="Recent Searches">
            {recent.map((q) =>
              queryItem(q, Icon.Clock, {
                extra: (
                  <>
                    <Action
                      title="Remove from History"
                      icon={Icon.Trash}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => setRecent((old) => old.filter((r) => r !== q))}
                    />
                    <Action title="Clear History" icon={Icon.Trash} onAction={() => setRecent([])} />
                  </>
                ),
              }),
            )}
          </List.Section>
        </>
      )}
    </List>
  );
}

const CARDS_PER_PAGE = 9;
const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

function Results({ store, query: initialQuery }: { store: Store; query: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [text, setText] = useState("");
  const [, setRecent] = useCachedState<string[]>("recent-searches", []);
  const { hideSponsored } = getPreferenceValues<Preferences>();
  const typed = text.trim();
  const { data: suggested } = useSuggestions(store, typed);
  const [sort, setSort] = useState<SortKey>("relevance");
  const [preferCards, setPreferCards] = useCachedState("results-as-cards", true);
  const [filtering, setFiltering] = useState(false);
  const [page, setPage] = useState(0);
  const { data, error, isLoading, pagination, revalidate } = useCachedPromise(
    (s: Store, q: string, order: SortKey) =>
      async ({ page }: { page: number }) => {
        const products = await searchProducts(s, q, page + 1, order);
        return { data: products, hasMore: products.length > 0 && page < 6 };
      },
    [store, query, sort],
    { onError: reportStale },
  );
  const blocked = error && (isBlocking(error) || !data?.length);
  // Amazon sometimes repeats results on the next page.
  const all = blocked ? [] : mergeProducts(data ?? [], hideSponsored);
  const words = typed.toLowerCase().split(/\s+/);
  const products = all.filter((p) => words.every((w) => p.title.toLowerCase().includes(w)));
  const onlyAds = !typed && all.length === 0 && Boolean(data?.length);

  // The list takes over for filtering and problems because only it has a search field.
  const asCards = preferCards && !filtering && !typed && all.length > 0;
  const shown = all.slice(page * CARDS_PER_PAGE, (page + 1) * CARDS_PER_PAGE);
  const hasNext = all.length > (page + 1) * CARDS_PER_PAGE || Boolean(pagination?.hasMore);
  const cards = usePromise(cardFiles, [shown, environment.appearance === "dark"], { execute: asCards });
  const nextPage = () => {
    // Load early so that the page after next is ready
    if (all.length < (page + 3) * CARDS_PER_PAGE && pagination?.hasMore) pagination.onLoadMore();
    if (all.length > (page + 1) * CARDS_PER_PAGE) setPage(page + 1);
  };
  const changeSort = (key: SortKey) => {
    setSort(key);
    setPage(0);
  };

  const searchAgain = (q: string) => {
    setPage(0);
    setFiltering(false);
    setQuery(q);
    setText("");
    setRecent(addRecent(q));
  };
  const extendsQuery = typed.toLowerCase().includes(query.toLowerCase());
  const nextQueries = typed
    ? [...new Set([...(extendsQuery ? [] : [`${query} ${typed}`]), typed, ...(suggested ?? [])])]
    : [];

  const placeholder = `Filter “${query}” or search again`;
  const title = `${store.flag} ${query}`;
  const emptyTitle = isLoading ? "Searching Amazon…" : onlyAds ? "Only sponsored results" : "No results";
  const emptyText =
    !isLoading && onlyAds ? "They are hidden. You can change this in the extension preferences." : undefined;
  const sectionTitle = typed ? "Matching Results" : undefined;

  const productActions = (p: Product) => (
    <ActionPanel>
      <Action.Push
        title="View Product"
        icon={Icon.Eye}
        target={<ProductView store={store} asin={p.asin} title={p.title} known={p} />}
      />
      <AddToCartActions store={store} asin={p.asin} />
      <OpenInSafari url={productUrl(store, p.asin)} />
      <Action
        title="Show as Large Cards"
        icon={Icon.AppWindowList}
        shortcut={{ modifiers: ["cmd"], key: "i" }}
        onAction={() => {
          setText("");
          setFiltering(false);
          setPreferCards(true);
        }}
      />
      <Action.Push title="View Cart" icon={Icon.Cart} target={<CartCommand />} />
      <Action.CopyToClipboard
        title="Copy Link"
        content={productUrl(store, p.asin)}
        shortcut={{ modifiers: ["cmd"], key: "l" }}
      />
      <Action.CopyToClipboard title="Copy ASIN" content={p.asin} />
    </ActionPanel>
  );
  const queryActions = (q: string) => (
    <ActionPanel>
      <Action title="Search for This" icon={Icon.MagnifyingGlass} onAction={() => searchAgain(q)} />
      <OpenInSafari url={storeUrl(store, searchPath(q))} />
    </ActionPanel>
  );

  if (asCards) {
    return (
      <Detail
        isLoading={isLoading || cards.isLoading}
        navigationTitle={title}
        markdown={[
          ...(cards.data ?? []).map((file) => `![](${encodeURI(file)})`),
          cards.data ? `Page ${page + 1}${hasNext ? " · ⌘→ shows more results" : ""}` : "Loading results…",
        ].join("\n\n")}
        actions={
          <ActionPanel>
            <ActionPanel.Section title="Open Result">
              {shown.map((p, i) => (
                <Action.Push
                  key={p.asin}
                  title={`${i + 1}. ${p.title.length > 40 ? `${p.title.slice(0, 40).trim()}…` : p.title}`}
                  icon={p.image ?? Icon.Box}
                  shortcut={{ modifiers: ["cmd"], key: DIGITS[i] }}
                  target={<ProductView store={store} asin={p.asin} title={p.title} known={p} />}
                />
              ))}
            </ActionPanel.Section>
            <ActionPanel.Section>
              {hasNext && (
                <Action
                  title="More Results"
                  icon={Icon.ArrowRight}
                  shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
                  onAction={nextPage}
                />
              )}
              {page > 0 && (
                <Action
                  title="Previous Results"
                  icon={Icon.ArrowLeft}
                  shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
                  onAction={() => setPage(page - 1)}
                />
              )}
              <ActionPanel.Submenu title="Sort" icon={Icon.ArrowDown} shortcut={Keyboard.Shortcut.Common.Save}>
                {SORTS.map((s) => (
                  <Action
                    key={s.key}
                    title={s.title}
                    icon={s.key === sort ? Icon.Checkmark : Icon.Circle}
                    onAction={() => changeSort(s.key)}
                  />
                ))}
              </ActionPanel.Submenu>
              <Action
                title="Filter or Search Again"
                icon={Icon.Filter}
                shortcut={{ modifiers: ["cmd"], key: "f" }}
                onAction={() => setFiltering(true)}
              />
              <Action
                title="Show as List with Preview"
                icon={Icon.AppWindowSidebarLeft}
                shortcut={{ modifiers: ["cmd"], key: "i" }}
                onAction={() => setPreferCards(false)}
              />
              <OpenInSafari url={storeUrl(store, searchPath(query, 1, sort))} />
              <Action.Push title="View Cart" icon={Icon.Cart} target={<CartCommand />} />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={products.length > 0}
      pagination={pagination}
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      throttle
      navigationTitle={title}
      searchBarPlaceholder={placeholder}
      searchBarAccessory={
        <List.Dropdown tooltip="Sort Order" value={sort} onChange={(v) => changeSort(v as SortKey)}>
          {SORTS.map((s) => (
            <List.Dropdown.Item key={s.key} value={s.key} title={s.title} />
          ))}
        </List.Dropdown>
      }
    >
      {blocked ? (
        <ProblemView error={error} store={store} onRetry={revalidate} />
      ) : (
        <List.EmptyView title={emptyTitle} description={emptyText} />
      )}
      <List.Section title={sectionTitle}>
        {products.map((p) => (
          <List.Item
            key={p.asin}
            title={p.title}
            icon={p.image ?? Icon.Box}
            detail={<List.Item.Detail markdown={previewMarkdown(p, p.image && largeImage(p.image))} />}
            accessories={[
              ...(p.sponsored ? [{ tag: "Sponsored" }] : []),
              {
                text: shownPrice(p) ?? (p.rating ? `${p.rating} ★` : ""),
                tooltip: p.oldPrice && `Was ${p.oldPrice}`,
              },
            ]}
            actions={productActions(p)}
          />
        ))}
      </List.Section>
      <List.Section title="Search Again">
        {nextQueries.map((q) => (
          <List.Item key={`query-${q}`} title={q} icon={Icon.MagnifyingGlass} actions={queryActions(q)} />
        ))}
      </List.Section>
    </List>
  );
}
