import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Color, Detail, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getWildberriesClient } from "../api/client";
import { recordRecentProduct } from "../lib/async";
import {
  buildKeyValueTable,
  buildMarkdownTable,
  describeWbError,
  escapeMarkdownImageAlt,
  escapeMarkdownText,
  formatCompactCount,
  formatDeliveryHours,
  formatRub,
  modShortcut,
  sanitizeMarkdownProse,
  truncateText,
} from "../lib/format";
import { useScopedError } from "../lib/hooks";
import { buildProductUrl, isAllowedImageUrl } from "../lib/urls";
import { type ProductDetailData, fetchProductDetail } from "../services/wildberries";
import { ImportCookiesFromClipboardAction } from "./ImportCookiesFromClipboardAction";
import { ProductQuestionsView, ProductReviewsView, SellerProfileView } from "./ProductSubViews";
import { SessionCookiesForm } from "./SessionCookiesForm";

export interface ProductDetailViewProps {
  nmIdOrUrl: string | number;
  initialTitle?: string;
  /** Set true when rendered directly as a root command view (omits `navigationTitle`). */
  isRoot?: boolean;
  onInspectAnother?: () => void;
}

function buildProductMarkdown(data: ProductDetailData): string {
  const { product, warnings } = data;
  const sections: string[] = [];

  const cover = product.photos?.find((u) => isAllowedImageUrl(u));
  if (cover) {
    sections.push(`![${escapeMarkdownImageAlt(truncateText(product.name, 80))}](${cover})`);
  }

  sections.push(`# ${escapeMarkdownText(product.name)}`);

  if (product.breadcrumbs) {
    sections.push(`_${escapeMarkdownText(product.breadcrumbs)}_`);
  }

  if (warnings.length > 0) {
    const warnRows = warnings.map((w, i): [string, string] => [`Notice ${i + 1}`, w]);
    sections.push(buildKeyValueTable(warnRows, ["Notice", "Details"]));
  }

  if (product.sizes && product.sizes.length > 0) {
    const shownSizes = product.sizes.slice(0, 16);
    const sizeRows = shownSizes.map((s) => [
      s.name,
      s.wallet_price !== undefined ? formatRub(s.wallet_price) : s.price !== undefined ? formatRub(s.price) : "N/A",
      s.in_stock ? (s.qty !== undefined ? `${s.qty}${s.qty >= 46 ? "+" : ""}` : "In Stock") : "Out of Stock",
      [s.fulfillment, formatDeliveryHours(s.delivery_hours)].filter(Boolean).join(" · ") || "—",
    ]);
    const heading =
      product.sizes.length > shownSizes.length
        ? `## Sizes and Stock (Showing ${shownSizes.length} of ${product.sizes.length})`
        : "## Sizes and Stock";
    sections.push(`${heading}\n\n${buildMarkdownTable(["Size", "WB Wallet", "Stock", "Delivery"], sizeRows)}`);
  }

  if (product.price_history) {
    const ph = product.price_history;
    const summaryRows: Array<[string, string]> = [
      ["Lowest Recorded", formatRub(ph.min_price)],
      ["Highest Recorded", formatRub(ph.max_price)],
      ...(ph.avg_price !== undefined ? [["Average", formatRub(ph.avg_price)] as [string, string]] : []),
      ...(ph.current_vs_min_pct !== undefined
        ? [["Current vs. Min", `${ph.current_vs_min_pct >= 0 ? "+" : ""}${ph.current_vs_min_pct}%`] as [string, string]]
        : []),
      ...(ph.last_updated ? [["Last Recorded", ph.last_updated] as [string, string]] : []),
    ];
    const recentRows = ph.points.slice(-8).map((pt) => [pt.date, formatRub(pt.price)]);
    sections.push(
      `## Price History (${ph.points_count} points)\n\n${buildKeyValueTable(summaryRows, ["Metric", "Value"])}\n\n${buildMarkdownTable(["Date", "Price"], recentRows)}`,
    );
  } else if (product.price_history_note) {
    sections.push(`## Price History\n\n_${escapeMarkdownText(product.price_history_note)}_`);
  }

  if (product.specs && product.specs.length > 0) {
    const shown = product.specs.slice(0, 28);
    const specRows = shown.map((sp): [string, string] => [sp.name, truncateText(sp.value, 180)]);
    const heading =
      product.specs.length > shown.length
        ? `## Specifications (Showing ${shown.length} of ${product.specs.length})`
        : "## Specifications";
    sections.push(`${heading}\n\n${buildKeyValueTable(specRows, ["Specification", "Value"])}`);
  }

  const extraRows: Array<[string, string]> = [];
  if (product.compositions?.length) extraRows.push(["Composition", product.compositions.join(", ")]);
  if (product.contents) extraRows.push(["Package Contents", truncateText(product.contents, 220)]);
  if (product.colors?.length) extraRows.push(["Colors", product.colors.join(", ")]);
  if (product.weight_kg !== undefined) extraRows.push(["Weight", `${product.weight_kg} kg`]);
  if (product.volume_l !== undefined) extraRows.push(["Volume", `${product.volume_l} L`]);
  if (extraRows.length > 0) {
    sections.push(`## Additional Details\n\n${buildKeyValueTable(extraRows, ["Field", "Value"])}`);
  }

  if (product.description) {
    sections.push(`## Description\n\n${sanitizeMarkdownProse(truncateText(product.description, 2200))}`);
  }

  return sections.join("\n\n");
}

function buildErrorMarkdown(error: unknown): string {
  const info = describeWbError(error);
  const rows: Array<[string, string]> = [["Error", info.message]];
  if (info.code) rows.push(["Code", info.code]);
  if (info.hint) rows.push(["Recovery", info.hint]);
  return `# ${escapeMarkdownText(info.title)}\n\n${buildKeyValueTable(rows, ["Field", "Details"])}`;
}

export function ProductDetailView({
  nmIdOrUrl,
  initialTitle,
  isRoot = false,
  onInspectAnother,
}: ProductDetailViewProps) {
  const abortable = useRef<AbortController>(undefined);
  const activeFetchKeyRef = useRef<string>("");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const queryKey = String(nmIdOrUrl);
  const requestKey = `${queryKey}:${refreshNonce}`;

  const {
    data: result,
    isLoading,
    error,
  } = usePromise(
    async (target: string, nonce: number, key: string) => {
      activeFetchKeyRef.current = key;
      const client = getWildberriesClient();
      const detail = await fetchProductDetail(
        client,
        target,
        { bypassPublicCache: nonce > 0 },
        abortable.current?.signal,
      );
      return { key, detail };
    },
    [queryKey, refreshNonce, requestKey],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load Product" },
    },
  );

  const activeError = useScopedError(requestKey, error, isLoading, activeFetchKeyRef);
  const activeData = result?.key === requestKey ? result.detail : undefined;
  const effectiveLoading = isLoading || (!activeData && !activeError);

  useEffect(() => {
    if (!activeData) return;
    const p = activeData.product;
    recordRecentProduct({
      nmId: p.nm_id,
      title: p.name,
      brand: p.brand,
      url: p.url,
      walletPrice: p.wallet_price,
      regularPrice: p.price,
      rating: p.rating,
      imageUrl: p.photos?.[0],
      inspectedAt: new Date().toISOString(),
    });
  }, [activeData]);

  function handleRefresh() {
    getWildberriesClient().clearMemoryCache();
    setRefreshNonce((n) => n + 1);
  }

  const product = activeData?.product;
  const fallbackUrl = /^\d{4,15}$/.test(queryKey) ? buildProductUrl(queryKey) : "https://www.wildberries.ru/";
  const productUrl = product?.url || fallbackUrl;

  const markdown = activeError
    ? buildErrorMarkdown(activeError)
    : activeData
      ? buildProductMarkdown(activeData)
      : `# ${escapeMarkdownText(initialTitle || `Article ${queryKey}`)}\n\nLoading product details from Wildberries...`;

  const navProps = isRoot
    ? {}
    : { navigationTitle: truncateText(product?.name || initialTitle || `Article ${queryKey}`, 48) };

  return (
    <Detail
      {...navProps}
      isLoading={effectiveLoading}
      markdown={markdown}
      metadata={
        product ? (
          <Detail.Metadata>
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item
                text={!product.has_live_detail ? "CDN Snapshot" : product.in_stock ? "In Stock" : "Out of Stock"}
                color={!product.has_live_detail ? Color.Orange : product.in_stock ? Color.Green : Color.SecondaryText}
              />
              {product.discount_pct ? (
                <Detail.Metadata.TagList.Item text={`-${product.discount_pct}%`} color={Color.Magenta} />
              ) : null}
              {product.fulfillment ? (
                <Detail.Metadata.TagList.Item text={product.fulfillment} color={Color.Blue} />
              ) : null}
            </Detail.Metadata.TagList>

            {product.wallet_price !== undefined ? (
              <Detail.Metadata.Label
                title={`WB Wallet${product.wallet_discount_pct ? ` (-${product.wallet_discount_pct}%)` : ""}`}
                text={formatRub(product.wallet_price)}
                icon={Icon.CreditCard}
              />
            ) : null}
            {product.price !== undefined ? (
              <Detail.Metadata.Label title="Regular Price" text={formatRub(product.price)} />
            ) : null}
            {product.old_price !== undefined ? (
              <Detail.Metadata.Label title="Original Price" text={formatRub(product.old_price)} />
            ) : null}

            <Detail.Metadata.Separator />

            {product.rating !== undefined ? (
              <Detail.Metadata.Label
                title="Rating"
                text={`${product.rating.toFixed(1)} / 5${product.feedbacks_count !== undefined ? ` (${formatCompactCount(product.feedbacks_count)} reviews)` : ""}`}
                icon={Icon.Star}
              />
            ) : null}
            {product.delivery_hours !== undefined ? (
              <Detail.Metadata.Label
                title="Estimated Delivery"
                text={formatDeliveryHours(product.delivery_hours)}
                icon={Icon.Clock}
              />
            ) : null}
            {product.total_qty !== undefined ? (
              <Detail.Metadata.Label
                title="Available Stock"
                text={`${product.total_qty}${product.stock_capped ? "+" : ""} pcs`}
                icon={Icon.Box}
              />
            ) : null}

            <Detail.Metadata.Separator />

            {product.brand ? <Detail.Metadata.Label title="Brand" text={product.brand} /> : null}
            {product.seller?.name ? (
              <Detail.Metadata.Label
                title="Seller"
                text={`${product.seller.name}${product.seller.rating ? ` (${product.seller.rating.toFixed(1)}★)` : ""}`}
                icon={Icon.Store}
              />
            ) : null}
            <Detail.Metadata.Label title="Article ID" text={String(product.nm_id)} />
            {product.vendor_code ? <Detail.Metadata.Label title="Vendor Code" text={product.vendor_code} /> : null}
            <Detail.Metadata.Link title="Wildberries Page" target={product.url} text="Open in Browser" />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {activeError ? (
            <>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={handleRefresh} />
              <Action.OpenInBrowser title="Open on Wildberries" url={productUrl} />
              <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={handleRefresh} />
              <Action.Push
                title="Update Session Cookies"
                icon={Icon.Key}
                shortcut={modShortcut(["shift"], "u")}
                target={<SessionCookiesForm onSaved={handleRefresh} />}
              />
            </>
          ) : product ? (
            <>
              <Action.OpenInBrowser title="Open on Wildberries" url={product.url} />
              <Action.Push
                title="View Customer Reviews"
                icon={Icon.Star}
                target={<ProductReviewsView nmId={product.nm_id} imtId={product.imt_id} productTitle={product.name} />}
              />
              <ActionPanel.Section title="Product Insights">
                <Action.Push
                  title="View Questions and Answers"
                  icon={Icon.QuestionMarkCircle}
                  shortcut={modShortcut(["shift"], "q")}
                  target={
                    <ProductQuestionsView nmId={product.nm_id} imtId={product.imt_id} productTitle={product.name} />
                  }
                />
                {product.seller ? (
                  <Action.Push
                    title="View Seller Profile"
                    icon={Icon.Store}
                    shortcut={modShortcut(["shift"], "s")}
                    target={
                      <SellerProfileView
                        sellerId={product.seller.id}
                        sellerName={product.seller.name}
                        sellerRating={product.seller.rating}
                      />
                    }
                  />
                ) : null}
              </ActionPanel.Section>
              <ActionPanel.Section title="Copy">
                <Action.CopyToClipboard
                  title="Copy Product URL"
                  content={product.url}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action.CopyToClipboard
                  title="Copy Article ID"
                  content={String(product.nm_id)}
                  shortcut={modShortcut(["shift"], "i")}
                />
              </ActionPanel.Section>
              <ActionPanel.Section title="Session and Refresh">
                {onInspectAnother ? (
                  <Action
                    title="Inspect Another Product"
                    icon={Icon.MagnifyingGlass}
                    shortcut={modShortcut(["shift"], "n")}
                    onAction={onInspectAnother}
                  />
                ) : null}
                <Action
                  title="Refresh Product"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={handleRefresh}
                />
                <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={handleRefresh} />
                <Action.Push
                  title="Update Session Cookies"
                  icon={Icon.Key}
                  shortcut={modShortcut(["shift"], "u")}
                  target={<SessionCookiesForm onSaved={handleRefresh} />}
                />
              </ActionPanel.Section>
            </>
          ) : (
            <Action.OpenInBrowser title="Open on Wildberries" url={productUrl} />
          )}
          <ActionPanel.Section>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
