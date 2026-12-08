import { useEffect, useMemo, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  getPreferenceValues,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getWildberriesClient } from "./api/client";
import { ImportCookiesFromClipboardAction } from "./components/ImportCookiesFromClipboardAction";
import { PriceFilterForm } from "./components/PriceFilterForm";
import { ProductDetailView } from "./components/ProductDetailView";
import { ProductQuestionsView, ProductReviewsView, SellerProfileView } from "./components/ProductSubViews";
import { SessionCookiesForm } from "./components/SessionCookiesForm";
import { getRecentProducts } from "./lib/async";
import {
  buildKeyValueTable,
  describeWbError,
  escapeMarkdownImageAlt,
  escapeMarkdownText,
  formatCompactCount,
  formatDeliveryHours,
  formatRub,
  modShortcut,
  truncateText,
} from "./lib/format";
import { useScopedError } from "./lib/hooks";
import { buildProductUrl, isAllowedImageUrl, tryExtractNmId } from "./lib/urls";
import type { SearchProductItem } from "./parsers/catalog";
import { searchCatalog } from "./services/wildberries";
import type { ExtensionPreferences, RecentProductEntry, SearchFilterState, WbSearchSort } from "./types/wildberries";

const SORT_OPTIONS: ReadonlyArray<{ value: WbSearchSort; title: string }> = [
  { value: "popular", title: "Popular" },
  { value: "rate", title: "Top Rated" },
  { value: "priceup", title: "Price: Low to High" },
  { value: "pricedown", title: "Price: High to Low" },
  { value: "newly", title: "Newest" },
  { value: "benefit", title: "Biggest Savings" },
];

const SEARCH_DEBOUNCE_MS = 380;

interface SearchRow {
  requestKey: string;
  item: SearchProductItem;
  total?: number;
  walletDiscountPct: number;
}

interface SearchPageMeta {
  key: string;
  total?: number;
  walletDiscountPct: number;
  warnings: string[];
}

function formatFilterSummary(filters: SearchFilterState): string {
  const parts: string[] = [];
  if (filters.priceMin !== undefined && filters.priceMax !== undefined) {
    parts.push(`${formatRub(filters.priceMin)}–${formatRub(filters.priceMax)}`);
  } else if (filters.priceMin !== undefined) {
    parts.push(`From ${formatRub(filters.priceMin)}`);
  } else if (filters.priceMax !== undefined) {
    parts.push(`Up to ${formatRub(filters.priceMax)}`);
  }
  if (filters.highRating) parts.push("4.5+ Rating");
  if (filters.originalOnly) parts.push("Original");
  if (filters.inStockOnly) parts.push("In Stock");
  return parts.join(" · ");
}

function hasActiveFilters(filters: SearchFilterState): boolean {
  return (
    filters.priceMin !== undefined ||
    filters.priceMax !== undefined ||
    Boolean(filters.highRating) ||
    Boolean(filters.originalOnly) ||
    Boolean(filters.inStockOnly)
  );
}

function buildItemPreviewMarkdown(item: SearchProductItem, walletDiscountPct: number): string {
  const sections: string[] = [];
  if (item.image_url && isAllowedImageUrl(item.image_url)) {
    sections.push(`![${escapeMarkdownImageAlt(truncateText(item.name, 80))}](${item.image_url})`);
  }
  sections.push(`### ${escapeMarkdownText(item.name)}`);

  const rows: Array<[string, string]> = [];
  if (item.brand) rows.push(["Brand", item.brand]);
  rows.push(["Article ID", String(item.nm_id)]);
  if (item.wallet_price !== undefined) {
    rows.push([`WB Wallet (-${walletDiscountPct}%)`, formatRub(item.wallet_price)]);
  }
  if (item.price !== undefined) {
    rows.push(["Regular Price", formatRub(item.price)]);
  }
  if (item.old_price !== undefined && item.price !== undefined && item.old_price > item.price) {
    rows.push(["Original Price", formatRub(item.old_price)]);
  }
  if (item.discount_pct !== undefined && item.discount_pct > 0) {
    rows.push(["Discount", `-${item.discount_pct}%`]);
  }
  if (item.rating !== undefined) {
    const revStr = item.feedbacks !== undefined ? ` (${formatCompactCount(item.feedbacks)} reviews)` : "";
    rows.push(["Rating", `${item.rating.toFixed(1)} / 5${revStr}`]);
  }
  if (item.supplier) {
    const supRat = item.supplier_rating !== undefined ? ` (${item.supplier_rating.toFixed(1)}★)` : "";
    rows.push(["Seller", `${item.supplier}${supRat}`]);
  }
  rows.push([
    "Availability",
    item.in_stock
      ? item.qty !== undefined
        ? `${item.qty}${item.stock_capped ? "+" : ""} in stock`
        : "In Stock"
      : "Out of Stock",
  ]);
  const delivery = formatDeliveryHours(item.delivery_hours);
  if (delivery) rows.push(["Estimated Delivery", delivery]);
  if (item.colors && item.colors.length > 0) rows.push(["Colors", item.colors.join(", ")]);
  if (item.sizes && item.sizes.length > 0) {
    const suffix =
      item.sizes_count && item.sizes_count > item.sizes.length ? ` (+${item.sizes_count - item.sizes.length})` : "";
    rows.push(["Sizes", `${item.sizes.join(", ")}${suffix}`]);
  }
  if (item.feedback_points !== undefined && item.feedback_points > 0) {
    rows.push(["Review Bonus", `${item.feedback_points} pts`]);
  }

  sections.push(buildKeyValueTable(rows, ["Field", "Value"]));
  return sections.join("\n\n");
}

export default function SearchProductsCommand(props: { fallbackText?: string }) {
  const { push } = useNavigation();
  const [searchText, setSearchText] = useState(props.fallbackText?.trim() ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(props.fallbackText?.trim() ?? "");
  const [sort, setSort] = useState<WbSearchSort>("popular");
  const [filters, setFilters] = useState<SearchFilterState>({});
  const [showPreview, setShowPreview] = useState<boolean>(
    () => getPreferenceValues<ExtensionPreferences>().showDetailByDefault ?? true,
  );
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [pageMeta, setPageMeta] = useState<SearchPageMeta | null>(null);
  const [recentProducts] = useState<RecentProductEntry[]>(() => getRecentProducts());

  const abortable = useRef<AbortController>(undefined);
  const activeFetchKeyRef = useRef<string>("");

  // Debounce live typing
  useEffect(() => {
    const trimmed = searchText.trim();
    if (!trimmed) {
      setDebouncedQuery("");
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const directNmId = useMemo(() => tryExtractNmId(searchText), [searchText]);
  const filtersKey = useMemo(() => JSON.stringify(filters), [filters]);
  const baseQueryKey = `${debouncedQuery}|${sort}|${filtersKey}|${refreshNonce}`;
  const shouldSearch = debouncedQuery.length > 0 && directNmId === null && tryExtractNmId(debouncedQuery) === null;

  const {
    data: rawRows,
    isLoading,
    error,
    pagination,
  } = usePromise(
    (query: string, sortMode: WbSearchSort, filterObj: SearchFilterState, nonce: number, key: string) =>
      async (options: {
        page: number;
        cursor?: string;
      }): Promise<{
        data: SearchRow[];
        hasMore: boolean;
        cursor?: string;
      }> => {
        activeFetchKeyRef.current = key;
        const cursor = options.cursor ?? "1";
        const client = getWildberriesClient();
        const res = await searchCatalog(
          client,
          {
            query,
            sort: sortMode,
            filters: filterObj,
            cursor,
            bypassPublicCache: nonce > 0,
          },
          abortable.current?.signal,
        );
        setPageMeta({
          key,
          total: res.total,
          walletDiscountPct: res.walletDiscountPct,
          warnings: res.warnings,
        });
        return {
          data: res.items.map((item) => ({
            requestKey: key,
            item,
            total: res.total,
            walletDiscountPct: res.walletDiscountPct,
          })),
          hasMore: res.hasMore,
          cursor: res.nextCursor,
        };
      },
    [debouncedQuery, sort, filters, refreshNonce, baseQueryKey],
    {
      execute: shouldSearch,
      abortable,
      failureToastOptions: { title: "Wildberries Search Failed" },
    },
  );

  const items = useMemo(() => {
    const matched = (rawRows ?? []).filter((r) => r.requestKey === baseQueryKey);
    const seen = new Set<number>();
    const out: SearchProductItem[] = [];
    for (const row of matched) {
      if (!seen.has(row.item.nm_id)) {
        seen.add(row.item.nm_id);
        out.push(row.item);
      }
    }
    return out;
  }, [rawRows, baseQueryKey]);

  const activeMeta = pageMeta?.key === baseQueryKey ? pageMeta : null;
  const activeError = useScopedError(baseQueryKey, error, isLoading, activeFetchKeyRef);
  const walletDiscountPct = activeMeta?.walletDiscountPct ?? 3;
  const searchWarnings = activeMeta?.warnings ?? [];
  const filterBadge = formatFilterSummary(filters);

  function triggerFreshReload() {
    getWildberriesClient().clearMemoryCache();
    setPageMeta(null);
    setRefreshNonce((n) => n + 1);
  }

  function openFilterForm() {
    push(
      <PriceFilterForm
        initialFilters={filters}
        onApply={(nextFilters) => {
          setFilters(nextFilters);
        }}
      />,
    );
  }

  const filterAndSessionSection = (
    <ActionPanel.Section title="Filters & View">
      <Action
        title={hasActiveFilters(filters) ? "Edit Price & Quality Filters" : "Filter by Price & Rating"}
        icon={Icon.Filter}
        shortcut={modShortcut(["shift"], "f")}
        onAction={openFilterForm}
      />
      {hasActiveFilters(filters) ? (
        <Action
          title="Clear Active Filters"
          icon={Icon.XMarkCircle}
          shortcut={modShortcut(["shift"], "x")}
          onAction={() => setFilters({})}
        />
      ) : null}
      <Action
        title={showPreview ? "Hide Preview Pane" : "Show Preview Pane"}
        icon={Icon.Sidebar}
        shortcut={modShortcut(["shift"], "d")}
        onAction={() => setShowPreview((v) => !v)}
      />
      <Action
        title="Refresh Results"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={triggerFreshReload}
      />
    </ActionPanel.Section>
  );

  const sessionSection = (
    <ActionPanel.Section title="Session & Settings">
      <Action.Push
        title="Update Session Cookies"
        icon={Icon.Key}
        target={<SessionCookiesForm onSaved={triggerFreshReload} />}
      />
      <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={triggerFreshReload} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );

  const errorInfo = activeError ? describeWbError(activeError) : null;
  const hasMorePages = Boolean(shouldSearch && !activeError && pagination?.hasMore);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showPreview && items.length > 0}
      pagination={shouldSearch && !activeError ? pagination : undefined}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search Wildberries products, paste a URL, or enter an article ID..."
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Sort Results" value={sort} onChange={(val) => setSort(val as WbSearchSort)}>
          {SORT_OPTIONS.map((opt) => (
            <List.Dropdown.Item key={opt.value} value={opt.value} title={opt.title} />
          ))}
        </List.Dropdown>
      }
    >
      {/* Direct URL / Article ID shortcut */}
      {directNmId !== null ? (
        <List.Section title="Direct Product Lookup">
          <List.Item
            key={`direct-${directNmId}`}
            icon={{ source: Icon.MagnifyingGlass, tintColor: Color.Purple }}
            title={`Inspect Wildberries Article ${directNmId}`}
            subtitle={buildProductUrl(directNmId)}
            accessories={[{ tag: { value: "Direct Lookup", color: Color.Purple } }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Inspect Product Details"
                  icon={Icon.Eye}
                  target={<ProductDetailView nmIdOrUrl={directNmId} />}
                />
                <Action.OpenInBrowser title="Open on Wildberries" url={buildProductUrl(directNmId)} />
                <Action.Push
                  title="View Reviews"
                  icon={Icon.Message}
                  shortcut={modShortcut(["shift"], "v")}
                  target={<ProductReviewsView nmId={directNmId} />}
                />
                <Action.Push
                  title="View Questions"
                  icon={Icon.QuestionMarkCircle}
                  shortcut={modShortcut(["shift"], "q")}
                  target={<ProductQuestionsView nmId={directNmId} />}
                />
                <Action.CopyToClipboard
                  title="Copy Product URL"
                  content={buildProductUrl(directNmId)}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                {sessionSection}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {/* Error state */}
      {shouldSearch && errorInfo && items.length === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={errorInfo.title}
          description={[errorInfo.message, errorInfo.hint].filter(Boolean).join("\n\n")}
          actions={
            <ActionPanel>
              <Action title="Retry Search" icon={Icon.ArrowClockwise} onAction={triggerFreshReload} />
              <Action.Push
                title="Update Session Cookies"
                icon={Icon.Key}
                target={<SessionCookiesForm onSaved={triggerFreshReload} />}
              />
              <ImportCookiesFromClipboardAction
                shortcut={modShortcut(["shift"], "b")}
                onImported={triggerFreshReload}
              />
              <Action.OpenInBrowser title="Open Wildberries in Browser" url="https://www.wildberries.ru/" />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}

      {/* Initial idle state (no search text) */}
      {!searchText.trim() ? (
        recentProducts.length > 0 ? (
          <List.Section title="Recently Inspected" subtitle={`${recentProducts.length} cached`}>
            {recentProducts.map((rec, idx) => {
              const accessories: List.Item.Accessory[] = [];
              if (rec.walletPrice !== undefined) {
                accessories.push({ tag: { value: formatRub(rec.walletPrice), color: Color.Purple } });
              } else if (rec.regularPrice !== undefined) {
                accessories.push({ tag: { value: formatRub(rec.regularPrice), color: Color.PrimaryText } });
              }
              if (rec.rating !== undefined) {
                accessories.push({ text: `${rec.rating.toFixed(1)}★` });
              }
              return (
                <List.Item
                  key={`recent-${rec.nmId}-${idx}`}
                  icon={rec.imageUrl && isAllowedImageUrl(rec.imageUrl) ? { source: rec.imageUrl } : Icon.Clock}
                  title={rec.title}
                  subtitle={rec.brand ? `${rec.brand} · #${rec.nmId}` : `#${rec.nmId}`}
                  accessories={accessories}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Inspect Product Details"
                        icon={Icon.Eye}
                        target={<ProductDetailView nmIdOrUrl={rec.nmId} initialTitle={rec.title} />}
                      />
                      <Action.OpenInBrowser title="Open on Wildberries" url={rec.url} />
                      <Action.CopyToClipboard
                        title="Copy Product URL"
                        content={rec.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      {filterAndSessionSection}
                      {sessionSection}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ) : (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title="Search Wildberries Catalog"
            description={
              filterBadge
                ? `Active filters: ${filterBadge}. Type a product query, paste a wildberries.ru URL, or enter a numeric article ID.`
                : "Type a product query to search Wildberries, or paste a product URL / numeric article ID for instant lookup."
            }
            actions={
              <ActionPanel>
                <Action title="Filter by Price & Rating" icon={Icon.Filter} onAction={openFilterForm} />
                <Action.Push
                  title="Update Session Cookies"
                  icon={Icon.Key}
                  target={<SessionCookiesForm onSaved={triggerFreshReload} />}
                />
                <ImportCookiesFromClipboardAction
                  shortcut={modShortcut(["shift"], "b")}
                  onImported={triggerFreshReload}
                />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
        )
      ) : null}

      {/* Search warnings (e.g. decoy response notice) */}
      {shouldSearch && searchWarnings.length > 0 && items.length > 0 ? (
        <List.Section title="Notices">
          <List.Item
            key="search-warnings"
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
            title="Search Notice"
            subtitle={searchWarnings[0]}
            detail={
              showPreview ? (
                <List.Item.Detail
                  markdown={`### Search Notices\n\n${buildKeyValueTable(
                    searchWarnings.map((w, i): [string, string] => [`Notice ${i + 1}`, w]),
                    ["Notice", "Details"],
                  )}`}
                />
              ) : undefined
            }
            actions={
              <ActionPanel>
                <Action title="Refresh Results" icon={Icon.ArrowClockwise} onAction={triggerFreshReload} />
                {sessionSection}
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {/* Search results */}
      {shouldSearch && items.length > 0 ? (
        <List.Section
          title={`Results for "${truncateText(debouncedQuery, 42)}"`}
          subtitle={[
            activeMeta?.total !== undefined
              ? `${items.length} shown of ${formatCompactCount(activeMeta.total)}`
              : `${items.length} shown`,
            filterBadge ? `Filters: ${filterBadge}` : undefined,
          ]
            .filter(Boolean)
            .join(" · ")}
        >
          {items.map((item, idx) => {
            const accessories: List.Item.Accessory[] = [];
            if (!showPreview) {
              if (item.wallet_price !== undefined) {
                accessories.push({
                  tag: { value: formatRub(item.wallet_price), color: Color.Purple },
                  tooltip: `WB Wallet (-${walletDiscountPct}%)${item.price !== undefined ? ` · Regular: ${formatRub(item.price)}` : ""}`,
                });
              } else if (item.price !== undefined) {
                accessories.push({ tag: { value: formatRub(item.price), color: Color.PrimaryText } });
              }
              if (item.discount_pct !== undefined && item.discount_pct >= 10) {
                accessories.push({ tag: { value: `-${item.discount_pct}%`, color: Color.Green } });
              }
              if (item.rating !== undefined) {
                const revText = item.feedbacks !== undefined ? ` (${formatCompactCount(item.feedbacks)})` : "";
                accessories.push({ text: `${item.rating.toFixed(1)}★${revText}` });
              }
              const deliv = formatDeliveryHours(item.delivery_hours);
              if (deliv) {
                accessories.push({ text: deliv, tooltip: "Estimated delivery" });
              }
            } else if (item.wallet_price !== undefined) {
              accessories.push({ tag: { value: formatRub(item.wallet_price), color: Color.Purple } });
            } else if (item.price !== undefined) {
              accessories.push({ tag: { value: formatRub(item.price), color: Color.PrimaryText } });
            }

            const subtitleParts: string[] = [];
            if (item.brand) subtitleParts.push(item.brand);
            if (!item.in_stock) subtitleParts.push("Out of Stock");
            else if (item.supplier && !showPreview) subtitleParts.push(item.supplier);

            return (
              <List.Item
                key={`wb-${item.nm_id}-${idx}`}
                icon={item.image_url && isAllowedImageUrl(item.image_url) ? { source: item.image_url } : Icon.Box}
                title={item.name}
                subtitle={subtitleParts.join(" · ") || undefined}
                accessories={accessories}
                detail={
                  showPreview ? (
                    <List.Item.Detail markdown={buildItemPreviewMarkdown(item, walletDiscountPct)} />
                  ) : undefined
                }
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Product">
                      <Action.Push
                        title="Inspect Product Details"
                        icon={Icon.Eye}
                        target={<ProductDetailView nmIdOrUrl={item.nm_id} initialTitle={item.name} />}
                      />
                      <Action.OpenInBrowser title="Open on Wildberries" url={item.url} />
                      <Action.Push
                        title="View Reviews"
                        icon={Icon.Message}
                        shortcut={modShortcut(["shift"], "v")}
                        target={<ProductReviewsView nmId={item.nm_id} productTitle={item.name} />}
                      />
                      <Action.Push
                        title="View Questions"
                        icon={Icon.QuestionMarkCircle}
                        shortcut={modShortcut(["shift"], "q")}
                        target={<ProductQuestionsView nmId={item.nm_id} productTitle={item.name} />}
                      />
                      {item.supplier_id !== undefined ? (
                        <Action.Push
                          title="Inspect Seller Profile"
                          icon={Icon.Store}
                          shortcut={modShortcut(["shift"], "s")}
                          target={
                            <SellerProfileView
                              sellerId={item.supplier_id}
                              sellerName={item.supplier}
                              sellerRating={item.supplier_rating}
                            />
                          }
                        />
                      ) : null}
                    </ActionPanel.Section>

                    <ActionPanel.Section title="Copy">
                      <Action.CopyToClipboard
                        title="Copy Product URL"
                        content={item.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.CopyToClipboard
                        title="Copy Article ID"
                        content={String(item.nm_id)}
                        shortcut={modShortcut(["shift"], "i")}
                      />
                    </ActionPanel.Section>

                    {filterAndSessionSection}
                    {sessionSection}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}

      {/* Empty search result state (preserves Load Next Page whenever pagination.hasMore is true) */}
      {shouldSearch && !isLoading && !errorInfo && items.length === 0 ? (
        <List.EmptyView
          icon={
            searchWarnings.length > 0 ? { source: Icon.ExclamationMark, tintColor: Color.Orange } : Icon.MagnifyingGlass
          }
          title={hasMorePages ? "No Matches on Loaded Pages" : "No Matching Products Found"}
          description={[
            hasMorePages
              ? hasActiveFilters(filters)
                ? `All results on the loaded page(s) for "${debouncedQuery}" were excluded by active filters (${filterBadge}), but more pages are available. Load the next page or adjust your filters.`
                : `No matching products appeared on the loaded page(s) for "${debouncedQuery}", but more pages are available.`
              : hasActiveFilters(filters)
                ? `No Wildberries products matched "${debouncedQuery}" with active filters (${filterBadge}). Try clearing filters or adjusting your query.`
                : `No Wildberries products matched "${debouncedQuery}". Try a broader query or paste a product URL / article ID directly.`,
            ...searchWarnings,
          ]
            .filter(Boolean)
            .join("\n\n")}
          actions={
            <ActionPanel>
              {hasMorePages ? (
                <Action title="Load Next Page" icon={Icon.PlusCircle} onAction={() => pagination?.onLoadMore?.()} />
              ) : hasActiveFilters(filters) ? (
                <Action title="Clear Active Filters" icon={Icon.XMarkCircle} onAction={() => setFilters({})} />
              ) : (
                <Action title="Retry Search" icon={Icon.ArrowClockwise} onAction={triggerFreshReload} />
              )}
              <Action
                title="Edit Price & Quality Filters"
                icon={Icon.Filter}
                shortcut={modShortcut(["shift"], "f")}
                onAction={openFilterForm}
              />
              {hasMorePages && hasActiveFilters(filters) ? (
                <Action
                  title="Clear Active Filters"
                  icon={Icon.XMarkCircle}
                  shortcut={modShortcut(["shift"], "x")}
                  onAction={() => setFilters({})}
                />
              ) : null}
              <ImportCookiesFromClipboardAction
                shortcut={modShortcut(["shift"], "b")}
                onImported={triggerFreshReload}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}
