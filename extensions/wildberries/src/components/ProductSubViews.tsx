import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getWildberriesClient } from "../api/client";
import {
  buildKeyValueTable,
  describeWbError,
  escapeMarkdownImageAlt,
  escapeMarkdownText,
  formatCompactCount,
  formatDateShort,
  formatDeliveryHours,
  formatRub,
  modShortcut,
  sanitizeMarkdownProse,
  truncateText,
} from "../lib/format";
import { useScopedError } from "../lib/hooks";
import { buildProductUrl, buildSellerUrl, isAllowedImageUrl } from "../lib/urls";
import type { WbQuestionItem, WbReviewItem } from "../parsers/reviews";
import type { SellerProfile } from "../parsers/seller";
import { fetchProductQuestions, fetchProductReviews, fetchSellerProfile } from "../services/wildberries";
import type { WbReviewSortMode } from "../types/wildberries";
import { ImportCookiesFromClipboardAction } from "./ImportCookiesFromClipboardAction";
import { ProductDetailView } from "./ProductDetailView";
import { SessionCookiesForm } from "./SessionCookiesForm";

// ---------------------------------------------------------------------------
// Seller Profile View (Pushed)
// ---------------------------------------------------------------------------

export interface SellerProfileViewProps {
  sellerId: number;
  sellerName?: string;
  sellerRating?: number;
}

function buildSellerMarkdown(seller: SellerProfile, totalProducts?: number, warnings: string[] = []): string {
  const parts: string[] = [`### ${escapeMarkdownText(seller.name || `Seller #${seller.id}`)}`];
  const rows: Array<[string, string]> = [["Seller ID", String(seller.id)]];
  if (seller.rating !== undefined) rows.push(["Rating", `${seller.rating.toFixed(2)} / 5`]);
  if (seller.feedbacks_count !== undefined) rows.push(["Reviews", formatCompactCount(seller.feedbacks_count)]);
  if (seller.sales_count !== undefined) rows.push(["Items Sold", formatCompactCount(seller.sales_count)]);
  if (seller.registration_date) rows.push(["Registered", formatDateShort(seller.registration_date)]);
  if (seller.delivery_duration_hours !== undefined) {
    rows.push(["Avg. Delivery", formatDeliveryHours(seller.delivery_duration_hours)]);
  }
  if (totalProducts !== undefined) rows.push(["Catalog Size", formatCompactCount(totalProducts)]);
  if (seller.is_premium) rows.push(["Tier", "Premium Seller"]);
  if (seller.has_chestny_znak) rows.push(["Verification", "Chestny ZNAK Marked"]);
  parts.push(buildKeyValueTable(rows, ["Metric", "Value"]));

  const legalRows: Array<[string, string]> = [];
  if (seller.legal_name) legalRows.push(["Legal Entity", seller.legal_name]);
  if (seller.trademark) legalRows.push(["Trademark", seller.trademark]);
  if (seller.inn) legalRows.push(["INN", seller.inn]);
  if (seller.ogrn) legalRows.push(["OGRN / OGRNIP", seller.ogrn]);
  if (seller.kpp) legalRows.push(["KPP", seller.kpp]);
  if (seller.country_code) legalRows.push(["Country", seller.country_code]);
  if (seller.legal_address) legalRows.push(["Legal Address", seller.legal_address]);
  if (legalRows.length > 0) {
    parts.push(`#### Registration Details\n\n${buildKeyValueTable(legalRows, ["Field", "Details"])}`);
  }

  if (warnings.length > 0) {
    parts.push(
      buildKeyValueTable(
        warnings.map((w, i): [string, string] => [`Notice ${i + 1}`, w]),
        ["Notice", "Details"],
      ),
    );
  }
  return parts.join("\n\n");
}

export function SellerProfileView({ sellerId, sellerName, sellerRating }: SellerProfileViewProps) {
  const abortable = useRef<AbortController>(undefined);
  const activeFetchKeyRef = useRef<string>("");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const requestKey = `seller:${sellerId}:${refreshNonce}`;

  const {
    data: result,
    isLoading,
    error,
  } = usePromise(
    async (
      sid: number,
      fallbackName: string | undefined,
      fallbackRating: number | undefined,
      nonce: number,
      key: string,
    ) => {
      activeFetchKeyRef.current = key;
      const client = getWildberriesClient();
      const data = await fetchSellerProfile(
        client,
        sid,
        { fallbackName, fallbackRating, includeProducts: true, bypassPublicCache: nonce > 0 },
        abortable.current?.signal,
      );
      return { key, data };
    },
    [sellerId, sellerName, sellerRating, refreshNonce, requestKey],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Seller Profile" },
    },
  );

  const activeError = useScopedError(requestKey, error, isLoading, activeFetchKeyRef);
  const activeData = result?.key === requestKey ? result.data : undefined;
  const effectiveLoading = isLoading || (!activeData && !activeError);
  const errInfo = activeError ? describeWbError(activeError) : null;
  const sellerUrl = buildSellerUrl(sellerId);
  const navTitle = truncateText(activeData?.seller.name || sellerName || `Seller #${sellerId}`, 48);

  function handleSellerRefresh() {
    getWildberriesClient().clearMemoryCache();
    setRefreshNonce((n) => n + 1);
  }

  return (
    <List
      navigationTitle={navTitle}
      isLoading={effectiveLoading}
      isShowingDetail={Boolean(activeData) && !activeError}
      searchBarPlaceholder="Filter seller details and catalog items..."
    >
      {activeError ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errInfo?.title || "Failed to Load Seller"}
          description={errInfo?.hint ? `${errInfo.message}\n\n${errInfo.hint}` : errInfo?.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleSellerRefresh} />
              <Action.OpenInBrowser title="Open Seller on Wildberries" url={sellerUrl} />
              <ImportCookiesFromClipboardAction
                shortcut={modShortcut(["shift"], "b")}
                onImported={handleSellerRefresh}
              />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : activeData ? (
        <>
          <List.Section title="Seller Profile">
            <List.Item
              key={`seller-overview-${activeData.seller.id}`}
              title={activeData.seller.name || `Seller #${activeData.seller.id}`}
              subtitle={activeData.seller.legal_name || `ID ${activeData.seller.id}`}
              icon={Icon.Store}
              accessories={[
                ...(activeData.seller.rating !== undefined
                  ? [{ text: activeData.seller.rating.toFixed(2), icon: Icon.Star }]
                  : []),
                ...(activeData.seller.sales_count !== undefined
                  ? [
                      {
                        tag: { value: `${formatCompactCount(activeData.seller.sales_count)} sold`, color: Color.Green },
                      },
                    ]
                  : []),
              ]}
              detail={
                <List.Item.Detail
                  markdown={buildSellerMarkdown(activeData.seller, activeData.totalProducts, activeData.warnings)}
                />
              }
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Seller on Wildberries" url={activeData.seller.url || sellerUrl} />
                  <Action.CopyToClipboard title="Copy Seller URL" content={activeData.seller.url || sellerUrl} />
                  {activeData.seller.inn ? (
                    <Action.CopyToClipboard
                      title="Copy Seller INN"
                      content={activeData.seller.inn}
                      shortcut={modShortcut(["shift"], "i")}
                    />
                  ) : null}
                  <Action
                    title="Refresh Seller Profile"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={handleSellerRefresh}
                  />
                </ActionPanel>
              }
            />
          </List.Section>

          {activeData.products.length > 0 ? (
            <List.Section
              title="Popular Products from This Seller"
              subtitle={
                activeData.totalProducts !== undefined
                  ? `${formatCompactCount(activeData.totalProducts)} total`
                  : `${activeData.products.length} shown`
              }
            >
              {activeData.products.map((item, idx) => {
                const payable = item.wallet_price ?? item.price;
                const thumb =
                  item.image_url && isAllowedImageUrl(item.image_url) ? { source: item.image_url } : Icon.Box;
                const prodMd = [
                  item.image_url && isAllowedImageUrl(item.image_url)
                    ? `![${escapeMarkdownImageAlt(truncateText(item.name, 70))}](${item.image_url})`
                    : "",
                  `### ${escapeMarkdownText(item.name)}`,
                  buildKeyValueTable(
                    [
                      ...(item.brand ? [["Brand", item.brand] as [string, string]] : []),
                      ...(item.wallet_price !== undefined
                        ? [["WB Wallet Price", formatRub(item.wallet_price)] as [string, string]]
                        : []),
                      ...(item.price !== undefined
                        ? [["Regular Price", formatRub(item.price)] as [string, string]]
                        : []),
                      ...(item.rating !== undefined
                        ? [
                            [
                              "Rating",
                              `${item.rating.toFixed(1)} / 5${item.feedbacks ? ` (${formatCompactCount(item.feedbacks)} reviews)` : ""}`,
                            ] as [string, string],
                          ]
                        : []),
                    ],
                    ["Field", "Value"],
                  ),
                ]
                  .filter(Boolean)
                  .join("\n\n");

                return (
                  <List.Item
                    key={`${item.nm_id}-${idx}`}
                    title={item.name}
                    subtitle={item.brand || `Article ${item.nm_id}`}
                    icon={thumb}
                    accessories={[
                      ...(item.rating !== undefined ? [{ text: item.rating.toFixed(1), icon: Icon.Star }] : []),
                      ...(payable !== undefined
                        ? [
                            {
                              tag: {
                                value: formatRub(payable),
                                color: item.wallet_price !== undefined ? Color.Purple : Color.Blue,
                              },
                            },
                          ]
                        : []),
                    ]}
                    detail={<List.Item.Detail markdown={prodMd} />}
                    actions={
                      <ActionPanel>
                        <Action.Push
                          title="Inspect Product"
                          icon={Icon.Eye}
                          target={<ProductDetailView nmIdOrUrl={item.nm_id} initialTitle={item.name} />}
                        />
                        <Action.OpenInBrowser title="Open Product on Wildberries" url={item.url} />
                        <Action.CopyToClipboard
                          title="Copy Product URL"
                          content={item.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          ) : null}
        </>
      ) : null}
    </List>
  );
}

// ---------------------------------------------------------------------------
// Customer Reviews View (Pushed, Paginated)
// ---------------------------------------------------------------------------

export interface ProductReviewsViewProps {
  nmId: number;
  imtId?: number;
  productTitle?: string;
}

function buildReviewMarkdown(review: WbReviewItem): string {
  const parts: string[] = [];
  const headerBits = [
    review.rating !== undefined ? `${"★".repeat(review.rating)}${"☆".repeat(Math.max(0, 5 - review.rating))}` : "",
    review.author || "Anonymous Buyer",
    review.created_at ? formatDateShort(review.created_at) : "",
  ].filter(Boolean);
  parts.push(`### ${escapeMarkdownText(headerBits.join(" · "))}`);

  const metaRows: Array<[string, string]> = [];
  if (review.color) metaRows.push(["Color", review.color]);
  if (review.size) metaRows.push(["Size", review.size]);
  if (review.matching_size) metaRows.push(["Fit", review.matching_size]);
  if (review.pluses !== undefined || review.minuses !== undefined) {
    metaRows.push(["Helpful Votes", `+${review.pluses ?? 0} / -${review.minuses ?? 0}`]);
  }
  if (review.bables?.length) metaRows.push(["Tags", review.bables.join(", ")]);
  if (review.photos_count) metaRows.push(["Photos", String(review.photos_count)]);
  if (review.has_video) metaRows.push(["Video", review.video_duration_sec ? `${review.video_duration_sec}s` : "Yes"]);
  if (metaRows.length > 0) parts.push(buildKeyValueTable(metaRows, ["Field", "Value"]));

  if (review.pros) {
    parts.push(`**Pros**\n\n${sanitizeMarkdownProse(review.pros)}`);
  }
  if (review.cons) {
    parts.push(`**Cons**\n\n${sanitizeMarkdownProse(review.cons)}`);
  }
  if (review.text) {
    parts.push(`**Comment**\n\n${sanitizeMarkdownProse(review.text)}`);
  }
  if (review.photo_urls && review.photo_urls.length > 0) {
    const validPhotos = review.photo_urls.filter((u) => isAllowedImageUrl(u)).slice(0, 3);
    if (validPhotos.length > 0) {
      parts.push(validPhotos.map((u, idx) => `![Review Photo ${idx + 1}](${u})`).join("\n\n"));
    }
  }
  if (review.seller_answer?.text) {
    const ansHeader = review.seller_answer.created_at
      ? `**Seller Reply (${formatDateShort(review.seller_answer.created_at)})**`
      : "**Seller Reply**";
    parts.push(`${ansHeader}\n\n${sanitizeMarkdownProse(review.seller_answer.text)}`);
  }
  return parts.join("\n\n");
}

export function ProductReviewsView({ nmId, imtId, productTitle }: ProductReviewsViewProps) {
  const [sort, setSort] = useState<WbReviewSortMode>("newest");
  const [nmIdOnly, setNmIdOnly] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const abortable = useRef<AbortController>(undefined);
  const activeFetchKeyRef = useRef<string>("");
  const requestKey = `rev:${nmId}:${imtId ?? 0}:${sort}:${nmIdOnly ? 1 : 0}:${refreshNonce}`;

  const {
    data: pages,
    isLoading,
    error,
    pagination,
  } = usePromise(
    (
      id: number,
      rootImt: number | undefined,
      sortMode: WbReviewSortMode,
      ownOnly: boolean,
      nonce: number,
      key: string,
    ) =>
      async (options: { cursor?: string }) => {
        activeFetchKeyRef.current = key;
        const offset = Math.max(0, Number.parseInt(options.cursor || "0", 10) || 0);
        const client = getWildberriesClient();
        const res = await fetchProductReviews(
          client,
          {
            nmId: id,
            imtId: rootImt,
            sort: sortMode,
            nmIdOnly: ownOnly,
            offset,
            limit: 25,
            bypassPublicCache: nonce > 0,
          },
          abortable.current?.signal,
        );
        return {
          data: res.reviews.map((review) => ({
            requestKey: key,
            review,
            summary: res.ai_summary,
            tags: res.tags,
            totalCount: res.total_count,
            rating: res.rating,
          })),
          hasMore: res.has_next,
          cursor: res.has_next ? String(offset + res.reviews.length) : undefined,
        };
      },
    [nmId, imtId, sort, nmIdOnly, refreshNonce, requestKey],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Reviews" },
    },
  );

  const activeError = useScopedError(requestKey, error, isLoading, activeFetchKeyRef);
  const rows = (pages ?? []).filter((r) => r.requestKey === requestKey);
  const effectiveLoading = isLoading && rows.length === 0;
  const errInfo = activeError ? describeWbError(activeError) : null;
  const productUrl = buildProductUrl(nmId);
  const firstMeta = rows[0];

  const navTitle = truncateText(productTitle ? `Reviews — ${productTitle}` : `Reviews — #${nmId}`, 48);

  function handleReviewsRefresh() {
    getWildberriesClient().clearMemoryCache();
    setRefreshNonce((n) => n + 1);
  }

  return (
    <List
      navigationTitle={navTitle}
      isLoading={isLoading}
      isShowingDetail={rows.length > 0 && !activeError}
      pagination={!activeError ? pagination : undefined}
      searchBarPlaceholder="Filter loaded reviews..."
      searchBarAccessory={
        <List.Dropdown tooltip="Sort Reviews" value={sort} onChange={(v) => setSort(v as WbReviewSortMode)}>
          <List.Dropdown.Item title="Newest First" value="newest" />
          <List.Dropdown.Item title="Balanced Audit (Critical + Media)" value="audit" />
          <List.Dropdown.Item title="Most Helpful" value="helpful" />
          <List.Dropdown.Item title="Lowest Rating First" value="rating_low" />
          <List.Dropdown.Item title="Highest Rating First" value="rating_high" />
        </List.Dropdown>
      }
    >
      {activeError ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errInfo?.title || "Failed to Load Reviews"}
          description={errInfo?.hint ? `${errInfo.message}\n\n${errInfo.hint}` : errInfo?.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleReviewsRefresh} />
              <Action.OpenInBrowser title="Open Product on Wildberries" url={productUrl} />
              <ImportCookiesFromClipboardAction
                shortcut={modShortcut(["shift"], "b")}
                onImported={handleReviewsRefresh}
              />
            </ActionPanel>
          }
        />
      ) : rows.length === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Star}
          title="No Customer Reviews"
          description={
            nmIdOnly
              ? `No reviews matched exact article #${nmId}. Try showing all variants in the card group.`
              : `No customer reviews were found for product #${nmId}.`
          }
          actions={
            <ActionPanel>
              {nmIdOnly ? (
                <Action
                  title="Show All Variants in Card Group"
                  icon={Icon.Layers}
                  onAction={() => setNmIdOnly(false)}
                />
              ) : (
                <Action.OpenInBrowser title="Open Product on Wildberries" url={productUrl} />
              )}
              <Action
                title="Refresh Reviews"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={handleReviewsRefresh}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {firstMeta?.summary ? (
            <List.Section title="AI Review Summary">
              <List.Item
                key="reviews-ai-summary"
                title="Customer Consensus"
                subtitle={firstMeta.rating !== undefined ? `Rating ${firstMeta.rating.toFixed(1)} / 5` : undefined}
                icon={{ source: Icon.Stars, tintColor: Color.Purple }}
                accessories={
                  firstMeta.summary.based_on_count !== undefined
                    ? [
                        {
                          tag: {
                            value: `${formatCompactCount(firstMeta.summary.based_on_count)} reviews`,
                            color: Color.Blue,
                          },
                        },
                      ]
                    : []
                }
                detail={
                  <List.Item.Detail
                    markdown={[
                      "### Customer Consensus",
                      firstMeta.summary.summary ? sanitizeMarkdownProse(firstMeta.summary.summary) : "",
                      firstMeta.summary.pros?.length
                        ? buildKeyValueTable(
                            firstMeta.summary.pros.map((p, i): [string, string] => [`Pro ${i + 1}`, p]),
                            ["Strength", "Details"],
                          )
                        : "",
                      firstMeta.summary.cons?.length
                        ? buildKeyValueTable(
                            firstMeta.summary.cons.map((c, i): [string, string] => [`Con ${i + 1}`, c]),
                            ["Drawback", "Details"],
                          )
                        : "",
                      firstMeta.tags?.length
                        ? buildKeyValueTable(
                            firstMeta.tags.map((t): [string, string] => [
                              t.name,
                              t.count !== undefined ? `${t.count} mentions` : "Mentioned",
                            ]),
                            ["Frequent Topic", "Count"],
                          )
                        : "",
                    ]
                      .filter(Boolean)
                      .join("\n\n")}
                  />
                }
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser title="Open Product on Wildberries" url={productUrl} />
                    <Action
                      title={nmIdOnly ? "Show All Card Variants" : "Filter to Exact Article Only"}
                      icon={Icon.Filter}
                      onAction={() => setNmIdOnly((v) => !v)}
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          ) : null}

          <List.Section
            title="Customer Reviews"
            subtitle={
              firstMeta
                ? `${formatCompactCount(firstMeta.totalCount)} total${nmIdOnly ? ` · exact #${nmId}` : ""}`
                : undefined
            }
          >
            {rows.map(({ review }, idx) => {
              const snippet = review.text || review.pros || review.cons || "Rating only (no comment text)";
              const starColor =
                (review.rating ?? 5) >= 4 ? Color.Green : (review.rating ?? 5) === 3 ? Color.Orange : Color.Red;
              return (
                <List.Item
                  key={`${review.id}-${idx}`}
                  title={truncateText(snippet.replace(/\s+/g, " "), 72)}
                  subtitle={review.author || "Buyer"}
                  icon={{ source: Icon.Star, tintColor: starColor }}
                  accessories={[
                    ...(review.photos_count ? [{ icon: Icon.Image, tooltip: `${review.photos_count} photo(s)` }] : []),
                    ...(review.rating !== undefined ? [{ tag: { value: `${review.rating}★`, color: starColor } }] : []),
                  ]}
                  detail={<List.Item.Detail markdown={buildReviewMarkdown(review)} />}
                  actions={
                    <ActionPanel>
                      <Action.OpenInBrowser title="Open Product on Wildberries" url={productUrl} />
                      <Action.CopyToClipboard
                        title="Copy Review Text"
                        content={[review.pros, review.cons, review.text].filter(Boolean).join("\n")}
                      />
                      <Action
                        title={nmIdOnly ? "Show All Card Variants" : "Filter to Exact Article Only"}
                        icon={Icon.Filter}
                        shortcut={modShortcut(["shift"], "f")}
                        onAction={() => setNmIdOnly((v) => !v)}
                      />
                      <Action
                        title="Refresh Reviews"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={handleReviewsRefresh}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}

// ---------------------------------------------------------------------------
// Questions & Answers View (Pushed, Paginated)
// ---------------------------------------------------------------------------

export interface ProductQuestionsViewProps {
  nmId: number;
  imtId?: number;
  productTitle?: string;
}

function buildQuestionMarkdown(q: WbQuestionItem): string {
  const parts: string[] = [];
  const meta = [q.author || "Shopper", q.created_at ? formatDateShort(q.created_at) : ""].filter(Boolean).join(" · ");
  parts.push(`### Question (${escapeMarkdownText(meta || "Wildberries")})`);
  parts.push(sanitizeMarkdownProse(q.text));

  if (q.answer?.text) {
    const ansMeta = q.answer.created_at ? ` (${formatDateShort(q.answer.created_at)})` : "";
    parts.push(`### Seller Answer${escapeMarkdownText(ansMeta)}\n\n${sanitizeMarkdownProse(q.answer.text)}`);
  } else {
    parts.push("_Awaiting seller response._");
  }
  return parts.join("\n\n");
}

export function ProductQuestionsView({ nmId, imtId, productTitle }: ProductQuestionsViewProps) {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const abortable = useRef<AbortController>(undefined);
  const activeFetchKeyRef = useRef<string>("");
  const requestKey = `qa:${nmId}:${imtId ?? 0}:${refreshNonce}`;

  const {
    data: pages,
    isLoading,
    error,
    pagination,
  } = usePromise(
    (id: number, rootImt: number | undefined, nonce: number, key: string) => async (options: { cursor?: string }) => {
      activeFetchKeyRef.current = key;
      const skip = Math.max(0, Number.parseInt(options.cursor || "0", 10) || 0);
      const client = getWildberriesClient();
      const res = await fetchProductQuestions(
        client,
        { nmId: id, imtId: rootImt, skip, take: 30, bypassPublicCache: nonce > 0 },
        abortable.current?.signal,
      );
      return {
        data: res.questions.map((question) => ({
          requestKey: key,
          question,
          totalCount: res.total_count,
        })),
        hasMore: res.has_next,
        cursor: res.has_next ? String(skip + res.loaded_count) : undefined,
      };
    },
    [nmId, imtId, refreshNonce, requestKey],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Questions" },
    },
  );

  const activeError = useScopedError(requestKey, error, isLoading, activeFetchKeyRef);
  const rows = (pages ?? []).filter((r) => r.requestKey === requestKey);
  const errInfo = activeError ? describeWbError(activeError) : null;
  const productUrl = buildProductUrl(nmId);
  const navTitle = truncateText(productTitle ? `Q&A — ${productTitle}` : `Q&A — #${nmId}`, 48);

  function handleQuestionsRefresh() {
    getWildberriesClient().clearMemoryCache();
    setRefreshNonce((n) => n + 1);
  }

  return (
    <List
      navigationTitle={navTitle}
      isLoading={isLoading}
      isShowingDetail={rows.length > 0 && !activeError}
      pagination={!activeError ? pagination : undefined}
      searchBarPlaceholder="Filter loaded questions and answers..."
    >
      {activeError ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={errInfo?.title || "Failed to Load Questions"}
          description={errInfo?.hint ? `${errInfo.message}\n\n${errInfo.hint}` : errInfo?.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleQuestionsRefresh} />
              <Action.OpenInBrowser title="Open Product on Wildberries" url={productUrl} />
              <ImportCookiesFromClipboardAction
                shortcut={modShortcut(["shift"], "b")}
                onImported={handleQuestionsRefresh}
              />
              <Action.Push
                title="Update Session Cookies"
                icon={Icon.Key}
                shortcut={modShortcut(["shift"], "u")}
                target={<SessionCookiesForm onSaved={handleQuestionsRefresh} />}
              />
            </ActionPanel>
          }
        />
      ) : rows.length === 0 && !isLoading ? (
        <List.EmptyView
          icon={Icon.QuestionMarkCircle}
          title="No Questions Yet"
          description={`No customer questions were found for product #${nmId}.`}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Product on Wildberries" url={productUrl} />
              <Action
                title="Refresh Questions"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={handleQuestionsRefresh}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title="Questions and Answers"
          subtitle={rows[0] ? `${formatCompactCount(rows[0].totalCount)} total` : undefined}
        >
          {rows.map(({ question }, idx) => (
            <List.Item
              key={`${question.id}-${idx}`}
              title={truncateText(question.text.replace(/\s+/g, " "), 72)}
              subtitle={question.created_at ? formatDateShort(question.created_at) : undefined}
              icon={
                question.answer
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText }
              }
              accessories={[
                {
                  tag: {
                    value: question.answer ? "Answered" : "Pending",
                    color: question.answer ? Color.Green : Color.SecondaryText,
                  },
                },
              ]}
              detail={<List.Item.Detail markdown={buildQuestionMarkdown(question)} />}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Product on Wildberries" url={productUrl} />
                  <Action.CopyToClipboard
                    title="Copy Question and Answer"
                    content={question.answer ? `Q: ${question.text}\nA: ${question.answer.text}` : question.text}
                  />
                  <Action
                    title="Refresh Questions"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={handleQuestionsRefresh}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
