import { useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getWildberriesClient } from "./api/client";
import { ImportCookiesFromClipboardAction } from "./components/ImportCookiesFromClipboardAction";
import { ProductDetailView } from "./components/ProductDetailView";
import { SessionCookiesForm } from "./components/SessionCookiesForm";
import {
  buildKeyValueTable,
  describeWbError,
  escapeMarkdownImageAlt,
  escapeMarkdownText,
  formatCompactCount,
  formatDateShort,
  formatRub,
  modShortcut,
  truncateText,
} from "./lib/format";
import { useScopedError } from "./lib/hooks";
import { buildProductUrl, isAllowedImageUrl } from "./lib/urls";
import type {
  EnrichedCartResult,
  EnrichedFavoritesResult,
  ParsedActiveDeliveries,
  WbActiveDeliveryItem,
  WbEnrichedCartItem,
  WbEnrichedFavoriteItem,
  WbPurchaseItem,
  WbUserAddress,
} from "./parsers/account";
import {
  type WbAccountSummaryData,
  fetchAccountSummary,
  fetchActiveDeliveries,
  fetchCartReadOnly,
  fetchFavoritesReadOnly,
  fetchPurchaseHistory,
} from "./services/wildberries";
import type { WbAccountViewMode } from "./types/wildberries";

const VIEW_MODES: ReadonlyArray<{ value: WbAccountViewMode; title: string }> = [
  { value: "deliveries", title: "Active Deliveries" },
  { value: "history", title: "Purchase History" },
  { value: "cart", title: "Shopping Cart (Read-Only)" },
  { value: "favorites", title: "Favorites" },
  { value: "summary", title: "Account & Pickup Summary" },
];

type NonHistoryMode = Exclude<WbAccountViewMode, "history">;

type HubPayload =
  | { mode: "deliveries"; data: ParsedActiveDeliveries }
  | { mode: "cart"; data: EnrichedCartResult }
  | { mode: "favorites"; data: EnrichedFavoritesResult }
  | { mode: "summary"; data: WbAccountSummaryData };

interface HistoryRow {
  requestKey: string;
  purchase: WbPurchaseItem;
}

function formatPurchaseStatusLabel(status: WbPurchaseItem["status"]): { label: string; color: Color } {
  switch (status) {
    case "purchased":
      return { label: "Purchased", color: Color.Green };
    case "returned":
      return { label: "Returned", color: Color.Orange };
    case "defect_return":
      return { label: "Defect Return", color: Color.Red };
    case "canceled":
      return { label: "Canceled", color: Color.SecondaryText };
    case "rejected":
      return { label: "Declined", color: Color.SecondaryText };
    case "in_transit":
      return { label: "In Transit", color: Color.Blue };
    default:
      return { label: "Recorded", color: Color.SecondaryText };
  }
}

function buildDeliveryMarkdown(item: WbActiveDeliveryItem): string {
  const parts: string[] = [];
  if (item.image_url && isAllowedImageUrl(item.image_url)) {
    parts.push(`![${escapeMarkdownImageAlt(truncateText(item.name || "Delivery Item", 80))}](${item.image_url})`);
  }
  parts.push(`### ${escapeMarkdownText(item.name || (item.nm_id ? `Article #${item.nm_id}` : "Active Delivery"))}`);

  const rows: Array<[string, string]> = [];
  if (item.brand) rows.push(["Brand", item.brand]);
  if (item.nm_id !== undefined) rows.push(["Article ID", String(item.nm_id)]);
  if (item.status) rows.push(["Status", item.status]);
  if (item.is_ready_for_pickup) rows.push(["Pickup Status", "Ready for Pickup"]);
  if (item.has_pickup_code) {
    rows.push(["Pickup Code", "Hidden (use Copy Pickup Code action)"]);
  }
  if (item.total_price_rub !== undefined) {
    rows.push(["Total", formatRub(item.total_price_rub)]);
  } else if (item.price_rub !== undefined) {
    rows.push(["Price", formatRub(item.price_rub)]);
  }
  if (item.quantity !== undefined && item.quantity > 1) rows.push(["Quantity", String(item.quantity)]);
  if (item.is_paid !== undefined) rows.push(["Payment", item.is_paid ? "Paid" : "Pay on Pickup"]);
  if (item.size) rows.push(["Size", item.size]);
  if (item.color) rows.push(["Color", item.color]);
  if (item.supplier_name) rows.push(["Seller", item.supplier_name]);
  if (item.ordered_at) rows.push(["Ordered", formatDateShort(item.ordered_at) || item.ordered_at]);
  if (item.estimated_delivery_at) {
    rows.push(["Estimated Arrival", formatDateShort(item.estimated_delivery_at) || item.estimated_delivery_at]);
  }
  if (item.expiry_at) rows.push(["Storage Deadline", formatDateShort(item.expiry_at) || item.expiry_at]);
  if (item.office_address) rows.push(["Pickup Point", item.office_address]);
  else if (item.dst_office_id !== undefined) rows.push(["Pickup Office ID", String(item.dst_office_id)]);
  if (item.order_id) rows.push(["Order ID", item.order_id]);

  parts.push(buildKeyValueTable(rows, ["Field", "Details"]));
  return parts.join("\n\n");
}

function buildPurchaseMarkdown(item: WbPurchaseItem): string {
  const parts: string[] = [];
  if (item.image_url && isAllowedImageUrl(item.image_url)) {
    parts.push(`![${escapeMarkdownImageAlt(truncateText(item.name || "Purchased Item", 80))}](${item.image_url})`);
  }
  parts.push(`### ${escapeMarkdownText(item.name || (item.nm_id ? `Article #${item.nm_id}` : "Purchase Entry"))}`);

  const rows: Array<[string, string]> = [];
  if (item.brand) rows.push(["Brand", item.brand]);
  if (item.nm_id !== undefined) rows.push(["Article ID", String(item.nm_id)]);
  rows.push(["Status", formatPurchaseStatusLabel(item.status).label]);
  if (item.price_rub !== null) rows.push(["Price", formatRub(item.price_rub)]);
  if (item.size) rows.push(["Size", item.size]);
  if (item.color) rows.push(["Color", item.color]);
  if (item.payment_type) rows.push(["Payment Method", item.payment_type]);
  if (item.purchased_at) rows.push(["Completed", formatDateShort(item.purchased_at) || item.purchased_at]);
  if (item.created_at) rows.push(["Ordered", formatDateShort(item.created_at) || item.created_at]);
  if (item.order_id) rows.push(["Order ID", item.order_id]);

  parts.push(buildKeyValueTable(rows, ["Field", "Details"]));
  return parts.join("\n\n");
}

function buildCartItemMarkdown(item: WbEnrichedCartItem, walletPct: number): string {
  const parts: string[] = [];
  if (item.image_url && isAllowedImageUrl(item.image_url)) {
    parts.push(
      `![${escapeMarkdownImageAlt(truncateText(item.name || `Article #${item.nm_id}`, 80))}](${item.image_url})`,
    );
  }
  parts.push(`### ${escapeMarkdownText(item.name || `Article #${item.nm_id}`)}`);

  const rows: Array<[string, string]> = [];
  if (item.brand) rows.push(["Brand", item.brand]);
  rows.push(["Article ID", String(item.nm_id)]);
  if (item.size) rows.push(["Size", item.size]);
  rows.push(["Quantity", String(item.quantity)]);
  if (item.wallet_unit_price_rub !== undefined) {
    rows.push([`WB Wallet Unit (-${walletPct}%)`, formatRub(item.wallet_unit_price_rub)]);
  }
  if (item.unit_price_rub !== undefined) {
    rows.push(["Regular Unit Price", formatRub(item.unit_price_rub)]);
  } else {
    rows.push(["Live Unit Price", "Unavailable for selected size"]);
    if (item.price_snapshot_rub !== undefined) {
      rows.push(["Saved Price (Snapshot)", formatRub(item.price_snapshot_rub)]);
    }
  }
  if (item.old_price_rub !== undefined) rows.push(["Original Unit Price", formatRub(item.old_price_rub)]);
  if (item.wallet_line_total_rub !== undefined) {
    rows.push(["WB Wallet Line Total", formatRub(item.wallet_line_total_rub)]);
  }
  if (item.line_total_rub !== undefined) rows.push(["Regular Line Total", formatRub(item.line_total_rub)]);
  rows.push([
    "Availability",
    item.in_stock
      ? item.available_qty !== undefined
        ? `${item.available_qty} available`
        : "In Stock"
      : "Out of Stock",
  ]);
  rows.push(["Mode", "Read-Only (complete checkout on wildberries.ru)"]);

  parts.push(buildKeyValueTable(rows, ["Field", "Value"]));
  return parts.join("\n\n");
}

function buildFavoriteMarkdown(item: WbEnrichedFavoriteItem, walletPct: number): string {
  const parts: string[] = [];
  if (item.image_url && isAllowedImageUrl(item.image_url)) {
    parts.push(
      `![${escapeMarkdownImageAlt(truncateText(item.name || `Article #${item.nm_id}`, 80))}](${item.image_url})`,
    );
  }
  parts.push(`### ${escapeMarkdownText(item.name || `Article #${item.nm_id}`)}`);

  const rows: Array<[string, string]> = [];
  if (item.brand) rows.push(["Brand", item.brand]);
  rows.push(["Article ID", String(item.nm_id)]);
  if (item.wallet_price_rub !== undefined) {
    rows.push([`WB Wallet (-${walletPct}%)`, formatRub(item.wallet_price_rub)]);
  }
  if (item.price_rub !== undefined) rows.push(["Regular Price", formatRub(item.price_rub)]);
  if (item.old_price_rub !== undefined) rows.push(["Original Price", formatRub(item.old_price_rub)]);
  if (item.rating !== undefined) {
    const revStr = item.feedbacks !== undefined ? ` (${formatCompactCount(item.feedbacks)} reviews)` : "";
    rows.push(["Rating", `${item.rating.toFixed(1)} / 5${revStr}`]);
  }
  if (item.in_stock !== undefined) rows.push(["Availability", item.in_stock ? "In Stock" : "Out of Stock"]);
  if (item.folders && item.folders.length > 0) rows.push(["Folders", item.folders.join(", ")]);
  if (item.added_at) rows.push(["Saved", formatDateShort(item.added_at) || item.added_at]);

  parts.push(buildKeyValueTable(rows, ["Field", "Value"]));
  return parts.join("\n\n");
}

function buildSummaryProfileMarkdown(summary: WbAccountSummaryData): string {
  const rows: Array<[string, string]> = [];
  if (summary.profile?.first_name) rows.push(["Name", summary.profile.first_name]);
  if (summary.profile?.country) rows.push(["Country", summary.profile.country]);
  if (summary.grade?.loyalty_title) rows.push(["Loyalty Tier", summary.grade.loyalty_title]);
  if (summary.grade?.effective_wallet_discount_pct !== undefined) {
    rows.push(["WB Wallet Discount", `-${summary.grade.effective_wallet_discount_pct}%`]);
  } else if (summary.grade?.wallet_discount_pct !== undefined) {
    rows.push(["WB Wallet Discount", `-${summary.grade.wallet_discount_pct}%`]);
  }
  if (summary.grade?.is_wb_club !== undefined) rows.push(["WB Club", summary.grade.is_wb_club ? "Active" : "Inactive"]);
  if (summary.grade?.spp !== undefined) rows.push(["SPP Discount", `${summary.grade.spp}%`]);
  if (summary.grade?.purchase_percent !== undefined)
    rows.push(["Redemption Rate", `${summary.grade.purchase_percent}%`]);
  if (summary.grade?.order_count !== undefined) rows.push(["Total Orders", String(summary.grade.order_count)]);
  if (summary.grade?.total_purchase_sum_rub !== undefined) {
    rows.push(["Total Purchase Sum", formatRub(summary.grade.total_purchase_sum_rub)]);
  }
  if (summary.grade?.postpaid_limit_rub !== undefined) {
    rows.push(["Postpaid Limit", formatRub(summary.grade.postpaid_limit_rub)]);
  }
  if (summary.grade?.remaining_postpaid_limit_rub !== undefined) {
    rows.push(["Postpaid Remaining", formatRub(summary.grade.remaining_postpaid_limit_rub)]);
  }
  rows.push(["Effective Region Dest ID", String(summary.dest)]);
  rows.push(["Unread Notifications", String(summary.unreadNotifications)]);

  const sections = [`### Account & Loyalty Overview\n\n${buildKeyValueTable(rows, ["Metric", "Value"])}`];
  if (summary.warnings.length > 0) {
    sections.push(
      `#### Notices\n\n${buildKeyValueTable(
        summary.warnings.map((w, i): [string, string] => [`Notice ${i + 1}`, w]),
        ["Notice", "Details"],
      )}`,
    );
  }
  return sections.join("\n\n");
}

function buildBalanceMarkdown(summary: WbAccountSummaryData): string {
  const rows: Array<[string, string]> = [];
  if (summary.balance?.available_funds_rub !== undefined) {
    rows.push(["Available Funds", formatRub(summary.balance.available_funds_rub)]);
  }
  if (summary.balance?.wallet_balance_rub !== undefined) {
    rows.push(["WB Wallet Balance", formatRub(summary.balance.wallet_balance_rub)]);
  }
  if (summary.balance?.money_balance_rub !== undefined) {
    rows.push(["Money Balance", formatRub(summary.balance.money_balance_rub)]);
  }
  if (summary.balance?.wallet_status) rows.push(["WB Wallet Status", summary.balance.wallet_status]);
  if (summary.balance?.wallet_monthly_limit_unlimited) {
    rows.push(["Monthly Limit", "Unlimited"]);
  } else if (summary.balance?.wallet_monthly_limit_rub !== undefined) {
    rows.push(["Monthly Limit", formatRub(summary.balance.wallet_monthly_limit_rub)]);
  }
  if (summary.bonuses?.available_bonuses !== undefined) {
    rows.push(["Available Bonuses", String(summary.bonuses.available_bonuses)]);
  }
  if (summary.bonuses?.pending_bonuses !== undefined) {
    rows.push(["Pending Bonuses", String(summary.bonuses.pending_bonuses)]);
  }
  if (summary.bonuses?.burning_amount !== undefined && summary.bonuses.burning_amount > 0) {
    const exp = summary.bonuses.burning_date ? ` (expires ${formatDateShort(summary.bonuses.burning_date)})` : "";
    rows.push(["Expiring Bonuses", `${summary.bonuses.burning_amount}${exp}`]);
  }
  if (rows.length === 0) rows.push(["Status", "No balance or bonus data returned"]);
  return `### WB Wallet & Bonuses (Read-Only)\n\n${buildKeyValueTable(rows, ["Field", "Value"])}`;
}

function buildAddressMarkdown(addr: WbUserAddress): string {
  const rows: Array<[string, string]> = [
    ["Type", addr.type === "pickpoint" ? "Pickup Point" : addr.type === "courier" ? "Courier Delivery" : "Address"],
    ["Selected", addr.is_selected ? "Yes (Active)" : "No"],
    ["Address", addr.address],
  ];
  if (addr.city) rows.push(["City", addr.city]);
  if (addr.office_id !== undefined) rows.push(["Office ID", String(addr.office_id)]);
  if (addr.dest !== undefined) rows.push(["Region Dest ID", String(addr.dest)]);
  if (addr.work_time) rows.push(["Opening Hours", addr.work_time]);
  return `### Saved Delivery Address\n\n${buildKeyValueTable(rows, ["Field", "Details"])}`;
}

function buildNoticesMarkdown(sectionTitle: string, warnings: readonly string[]): string {
  return `### ${escapeMarkdownText(sectionTitle)} Notices\n\n${buildKeyValueTable(
    warnings.map((w, i): [string, string] => [`Notice ${i + 1}`, w]),
    ["Notice", "Details"],
  )}`;
}

export default function MyWildberriesCommand() {
  const [mode, setMode] = useState<WbAccountViewMode>("deliveries");
  const [showDetail, setShowDetail] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [historyMeta, setHistoryMeta] = useState<{ key: string; warnings: string[] } | null>(null);

  const authAbortable = useRef<AbortController>(undefined);
  const dataAbortable = useRef<AbortController>(undefined);
  const historyAbortable = useRef<AbortController>(undefined);
  const activeDataFetchKeyRef = useRef<string>("");
  const activeHistoryFetchKeyRef = useRef<string>("");

  // Zero-network local auth preflight
  const { data: authState, isLoading: authLoading } = usePromise(
    async (nonce: number) => {
      void nonce;
      const client = getWildberriesClient();
      const authenticated = await client.isAuthenticatedLocally(authAbortable.current?.signal);
      return { authenticated };
    },
    [refreshNonce],
    { abortable: authAbortable },
  );

  const isSignedIn = Boolean(authState?.authenticated);
  const isHistoryMode = mode === "history";
  const nonHistoryMode: NonHistoryMode = isHistoryMode ? "deliveries" : mode;
  const dataRequestKey = `${nonHistoryMode}|${refreshNonce}`;
  const historyRequestKey = `history|${refreshNonce}`;

  const {
    data: result,
    isLoading: dataLoading,
    error: dataError,
  } = usePromise(
    async (viewMode: NonHistoryMode, key: string): Promise<{ key: string; payload: HubPayload }> => {
      activeDataFetchKeyRef.current = key;
      const client = getWildberriesClient();
      const signal = dataAbortable.current?.signal;
      switch (viewMode) {
        case "deliveries":
          return { key, payload: { mode: "deliveries", data: await fetchActiveDeliveries(client, signal) } };
        case "cart":
          return { key, payload: { mode: "cart", data: await fetchCartReadOnly(client, signal) } };
        case "favorites":
          return { key, payload: { mode: "favorites", data: await fetchFavoritesReadOnly(client, signal) } };
        case "summary":
          return { key, payload: { mode: "summary", data: await fetchAccountSummary(client, signal) } };
      }
    },
    [nonHistoryMode, dataRequestKey],
    {
      execute: isSignedIn && !isHistoryMode,
      abortable: dataAbortable,
      failureToastOptions: { title: "Failed to Load My Wildberries" },
    },
  );

  const {
    data: historyRows,
    isLoading: historyLoading,
    error: historyError,
    pagination: historyPagination,
  } = usePromise(
    (nonce: number, key: string) =>
      async (options: { cursor?: string }): Promise<{ data: HistoryRow[]; hasMore: boolean; cursor?: string }> => {
        void nonce;
        activeHistoryFetchKeyRef.current = key;
        const client = getWildberriesClient();
        const res = await fetchPurchaseHistory(
          client,
          { cursor: options.cursor, limit: 50 },
          historyAbortable.current?.signal,
        );
        setHistoryMeta({ key, warnings: res.warnings ?? [] });
        return {
          data: res.purchases.map((purchase) => ({ requestKey: key, purchase })),
          hasMore: res.hasMore,
          cursor: res.nextCursor,
        };
      },
    [refreshNonce, historyRequestKey],
    {
      execute: isSignedIn && isHistoryMode,
      abortable: historyAbortable,
      failureToastOptions: { title: "Failed to Load Purchase History" },
    },
  );

  const scopedDataError = useScopedError(dataRequestKey, dataError, dataLoading, activeDataFetchKeyRef);
  const scopedHistoryError = useScopedError(historyRequestKey, historyError, historyLoading, activeHistoryFetchKeyRef);
  const activeError = isHistoryMode ? scopedHistoryError : scopedDataError;
  const activeLoading = authLoading || (isHistoryMode ? historyLoading : dataLoading);

  const currentPayload =
    !isHistoryMode && result && result.key === dataRequestKey && result.payload.mode === mode
      ? result.payload
      : undefined;

  const historyItems = useMemo(() => {
    const matched = (historyRows ?? []).filter((r) => r.requestKey === historyRequestKey);
    const seen = new Set<string>();
    const out: WbPurchaseItem[] = [];
    for (const row of matched) {
      const p = row.purchase;
      const id = p.shk_id || p.rid || `${p.order_id}:${p.nm_id}:${p.purchased_at}`;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(p);
      }
    }
    return out;
  }, [historyRows, historyRequestKey]);

  const historyLoaded = isHistoryMode && (historyMeta?.key === historyRequestKey || historyItems.length > 0);
  const historyWarnings = historyMeta?.key === historyRequestKey ? historyMeta.warnings : [];

  function triggerRefresh() {
    getWildberriesClient().clearMemoryCache();
    setHistoryMeta(null);
    setRefreshNonce((n) => n + 1);
  }

  const sessionSettingsSection = (
    <ActionPanel.Section title="Session & Settings">
      <Action.Push
        title="Update Session Cookies"
        icon={Icon.Key}
        target={<SessionCookiesForm onSaved={triggerRefresh} />}
      />
      <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={triggerRefresh} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );

  const sharedSections = (
    <>
      <ActionPanel.Section title="View">
        <Action
          title={showDetail ? "Hide Detail Pane" : "Show Detail Pane"}
          icon={Icon.Sidebar}
          shortcut={modShortcut(["shift"], "d")}
          onAction={() => setShowDetail((v) => !v)}
        />
        <Action
          title="Refresh Section"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={triggerRefresh}
        />
      </ActionPanel.Section>
      {sessionSettingsSection}
    </>
  );

  function renderNoticesSection(sectionTitle: string, warnings: readonly string[] | undefined, keyPrefix: string) {
    if (!warnings || warnings.length === 0) return null;
    return (
      <List.Section title="Notices" subtitle={`${warnings.length} warning${warnings.length === 1 ? "" : "s"}`}>
        <List.Item
          key={`${keyPrefix}-notices`}
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={warnings.length === 1 ? "Partial Data Notice" : `${warnings.length} Partial Data Notices`}
          subtitle={truncateText(warnings[0], 72)}
          detail={<List.Item.Detail markdown={buildNoticesMarkdown(sectionTitle, warnings)} />}
          actions={
            <ActionPanel>
              <Action title="Refresh Section" icon={Icon.ArrowClockwise} onAction={triggerRefresh} />
              {sessionSettingsSection}
            </ActionPanel>
          }
        />
      </List.Section>
    );
  }

  // Signed-out gate (zero network calls)
  if (!authLoading && !isSignedIn) {
    return (
      <List searchBarPlaceholder="Sign in with Wildberries browser cookies to view personal data...">
        <List.EmptyView
          icon={{ source: Icon.Person, tintColor: Color.Purple }}
          title="Sign In Required for My Wildberries"
          description={
            "My Wildberries is a strictly read-only hub for your deliveries, purchase history, shopping cart, favorites, and pickup points.\n\nSign in to wildberries.ru in any desktop browser, copy your cookies (including wbid-sdk-access-token and x_wbaas_token), and import them via clipboard or the Cookie Manager form."
          }
          actions={
            <ActionPanel>
              <Action.Push
                title="Update Session Cookies"
                icon={Icon.Key}
                target={<SessionCookiesForm onSaved={triggerRefresh} />}
              />
              <Action.OpenInBrowser title="Open Wildberries in Browser" url="https://www.wildberries.ru/" />
              <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={triggerRefresh} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const errorInfo = activeError ? describeWbError(activeError) : null;
  const hasVisibleListItems = isHistoryMode
    ? historyItems.length > 0
    : currentPayload?.mode === "deliveries"
      ? currentPayload.data.deliveries.length > 0
      : currentPayload?.mode === "cart"
        ? currentPayload.data.items.length > 0
        : currentPayload?.mode === "favorites"
          ? currentPayload.data.items.length > 0
          : currentPayload?.mode === "summary";

  return (
    <List
      isLoading={activeLoading}
      isShowingDetail={showDetail && hasVisibleListItems}
      pagination={isSignedIn && isHistoryMode && !activeError ? historyPagination : undefined}
      searchBarPlaceholder="Filter loaded items in this section..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="My Wildberries Section"
          value={mode}
          onChange={(val) => setMode(val as WbAccountViewMode)}
        >
          {VIEW_MODES.map((m) => (
            <List.Dropdown.Item key={m.value} value={m.value} title={m.title} />
          ))}
        </List.Dropdown>
      }
    >
      {/* Error state */}
      {errorInfo && !hasVisibleListItems ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={errorInfo.title}
          description={[errorInfo.message, errorInfo.hint].filter(Boolean).join("\n\n")}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={triggerRefresh} />
              <Action.Push
                title="Update Session Cookies"
                icon={Icon.Key}
                target={<SessionCookiesForm onSaved={triggerRefresh} />}
              />
              <ImportCookiesFromClipboardAction shortcut={modShortcut(["shift"], "b")} onImported={triggerRefresh} />
              <Action.OpenInBrowser title="Open Wildberries in Browser" url="https://www.wildberries.ru/lk" />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : null}

      {/* Active Deliveries */}
      {currentPayload?.mode === "deliveries" ? (
        currentPayload.data.deliveries.length === 0 ? (
          <List.EmptyView
            icon={
              currentPayload.data.warnings?.length
                ? { source: Icon.ExclamationMark, tintColor: Color.Orange }
                : Icon.Box
            }
            title={
              currentPayload.data.warnings?.length ? "Active Deliveries May Be Incomplete" : "No Active Deliveries"
            }
            description={
              currentPayload.data.warnings?.length
                ? [
                    "No active deliveries were returned, but one or more delivery feeds reported a warning:",
                    ...currentPayload.data.warnings,
                  ].join("\n\n")
                : "You have no items currently in transit or waiting for pickup on Wildberries."
            }
            actions={
              <ActionPanel>
                <Action title="Refresh Deliveries" icon={Icon.ArrowClockwise} onAction={triggerRefresh} />
                <Action.OpenInBrowser
                  title="Open Deliveries on Wildberries"
                  url="https://www.wildberries.ru/lk/myorders/delivery"
                />
                {sessionSettingsSection}
              </ActionPanel>
            }
          />
        ) : (
          <>
            {renderNoticesSection("Active Deliveries", currentPayload.data.warnings, "deliv")}
            <List.Section
              title="Active Deliveries"
              subtitle={[
                `${currentPayload.data.total_count} items`,
                currentPayload.data.ready_for_pickup_count > 0
                  ? `${currentPayload.data.ready_for_pickup_count} ready for pickup`
                  : undefined,
                currentPayload.data.total_price_rub > 0 ? formatRub(currentPayload.data.total_price_rub) : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              {currentPayload.data.deliveries.map((item, idx) => {
                const productUrl = item.nm_id
                  ? buildProductUrl(item.nm_id)
                  : "https://www.wildberries.ru/lk/myorders/delivery";
                const accessories: List.Item.Accessory[] = [];
                if (item.is_ready_for_pickup) {
                  accessories.push({ tag: { value: "Ready", color: Color.Green } });
                } else if (item.status) {
                  accessories.push({ tag: { value: truncateText(item.status, 24), color: Color.Blue } });
                }
                if (!showDetail && item.total_price_rub !== undefined) {
                  accessories.push({ text: formatRub(item.total_price_rub) });
                }

                return (
                  <List.Item
                    key={`deliv-${item.shk_id || item.rid || item.order_id || item.nm_id || "item"}-${idx}`}
                    icon={item.image_url && isAllowedImageUrl(item.image_url) ? { source: item.image_url } : Icon.Box}
                    title={item.name || (item.nm_id ? `Article #${item.nm_id}` : "Active Delivery")}
                    subtitle={item.brand || item.office_address || undefined}
                    accessories={accessories}
                    detail={<List.Item.Detail markdown={buildDeliveryMarkdown(item)} />}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Delivery">
                          {item.nm_id !== undefined ? (
                            <>
                              <Action.Push
                                title="Inspect Product Details"
                                icon={Icon.Eye}
                                target={<ProductDetailView nmIdOrUrl={item.nm_id} initialTitle={item.name} />}
                              />
                              <Action.OpenInBrowser title="Open on Wildberries" url={productUrl} />
                            </>
                          ) : (
                            <Action.OpenInBrowser
                              title="Open Deliveries on Wildberries"
                              url="https://www.wildberries.ru/lk/myorders/delivery"
                            />
                          )}
                          {item.pickup_code ? (
                            <Action.CopyToClipboard
                              title="Copy Pickup Code"
                              content={item.pickup_code}
                              concealed
                              shortcut={modShortcut(["shift"], "e")}
                            />
                          ) : null}
                          {item.office_address ? (
                            <Action.CopyToClipboard
                              title="Copy Pickup Point Address"
                              content={item.office_address}
                              concealed
                              shortcut={modShortcut(["shift"], "a")}
                            />
                          ) : null}
                          {item.nm_id !== undefined ? (
                            <Action.CopyToClipboard
                              title="Copy Product URL"
                              content={productUrl}
                              shortcut={Keyboard.Shortcut.Common.Copy}
                            />
                          ) : null}
                        </ActionPanel.Section>
                        {sharedSections}
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          </>
        )
      ) : null}

      {/* Purchase History (Paginated via @raycast/utils usePromise) */}
      {isHistoryMode && !activeError && historyLoaded ? (
        historyItems.length === 0 ? (
          <List.EmptyView
            icon={historyWarnings.length > 0 ? { source: Icon.ExclamationMark, tintColor: Color.Orange } : Icon.Receipt}
            title={historyWarnings.length > 0 ? "Purchase History May Be Incomplete" : "No Purchase History Found"}
            description={
              historyWarnings.length > 0
                ? ["No purchases were returned, and the feed reported warnings:", ...historyWarnings].join("\n\n")
                : "No completed or past Wildberries purchases were returned for this account."
            }
            actions={
              <ActionPanel>
                <Action title="Refresh Purchase History" icon={Icon.ArrowClockwise} onAction={triggerRefresh} />
                <Action.OpenInBrowser
                  title="Open Purchases on Wildberries"
                  url="https://www.wildberries.ru/lk/myorders/archive"
                />
                {sessionSettingsSection}
              </ActionPanel>
            }
          />
        ) : (
          <>
            {renderNoticesSection("Purchase History", historyWarnings, "hist")}
            <List.Section
              title="Purchase History"
              subtitle={`${historyItems.length} loaded · ${historyItems.filter((p) => p.status === "purchased").length} purchased`}
            >
              {historyItems.map((item, idx) => {
                const badge = formatPurchaseStatusLabel(item.status);
                const productUrl = item.nm_id
                  ? buildProductUrl(item.nm_id)
                  : "https://www.wildberries.ru/lk/myorders/archive";
                const accessories: List.Item.Accessory[] = [{ tag: { value: badge.label, color: badge.color } }];
                if (!showDetail && item.price_rub !== null) {
                  accessories.push({ text: formatRub(item.price_rub) });
                }

                return (
                  <List.Item
                    key={`hist-${item.shk_id || item.rid || item.order_id || item.nm_id || "row"}-${idx}`}
                    icon={
                      item.image_url && isAllowedImageUrl(item.image_url) ? { source: item.image_url } : Icon.Receipt
                    }
                    title={item.name || (item.nm_id ? `Article #${item.nm_id}` : "Purchase Item")}
                    subtitle={
                      [item.brand, formatDateShort(item.purchased_at || item.created_at)].filter(Boolean).join(" · ") ||
                      undefined
                    }
                    accessories={accessories}
                    detail={<List.Item.Detail markdown={buildPurchaseMarkdown(item)} />}
                    actions={
                      <ActionPanel>
                        <ActionPanel.Section title="Purchase">
                          {item.nm_id !== undefined ? (
                            <>
                              <Action.Push
                                title="Inspect Product Details"
                                icon={Icon.Eye}
                                target={<ProductDetailView nmIdOrUrl={item.nm_id} initialTitle={item.name} />}
                              />
                              <Action.OpenInBrowser title="Open on Wildberries" url={productUrl} />
                            </>
                          ) : (
                            <Action.OpenInBrowser
                              title="Open Archive on Wildberries"
                              url="https://www.wildberries.ru/lk/myorders/archive"
                            />
                          )}
                          {item.nm_id !== undefined ? (
                            <Action.CopyToClipboard
                              title="Copy Product URL"
                              content={productUrl}
                              shortcut={Keyboard.Shortcut.Common.Copy}
                            />
                          ) : null}
                        </ActionPanel.Section>
                        {sharedSections}
                      </ActionPanel>
                    }
                  />
                );
              })}
            </List.Section>
          </>
        )
      ) : null}

      {/* Shopping Cart (Read-Only) */}
      {currentPayload?.mode === "cart" ? (
        currentPayload.data.items.length === 0 ? (
          <List.EmptyView
            icon={
              currentPayload.data.warnings?.length
                ? { source: Icon.ExclamationMark, tintColor: Color.Orange }
                : Icon.Cart
            }
            title={
              currentPayload.data.warnings?.length ? "Shopping Cart Sync Reported a Warning" : "Shopping Cart Is Empty"
            }
            description={
              currentPayload.data.warnings?.length
                ? [
                    "No cart items were returned, and Wildberries reported a sync notice:",
                    ...currentPayload.data.warnings,
                  ].join("\n\n")
                : "Your Wildberries shopping cart currently has no items. This view is strictly read-only."
            }
            actions={
              <ActionPanel>
                <Action title="Refresh Cart" icon={Icon.ArrowClockwise} onAction={triggerRefresh} />
                <Action.OpenInBrowser title="Open Cart on Wildberries" url="https://www.wildberries.ru/lk/basket" />
                {sessionSettingsSection}
              </ActionPanel>
            }
          />
        ) : (
          <>
            {renderNoticesSection("Shopping Cart", currentPayload.data.warnings, "cart")}
            <List.Section
              title="Shopping Cart (Read-Only)"
              subtitle={
                currentPayload.data.live_priced_items === 0
                  ? `${currentPayload.data.total_quantity} qty · Live Prices Unavailable`
                  : currentPayload.data.unpriced_items > 0
                    ? `${currentPayload.data.total_quantity} qty · Partial Total (${currentPayload.data.live_priced_items}/${currentPayload.data.total_items} priced): WB Wallet ${formatRub(currentPayload.data.wallet_total_rub)} · Regular ${formatRub(currentPayload.data.total_rub)}`
                    : `${currentPayload.data.total_quantity} qty · WB Wallet ${formatRub(currentPayload.data.wallet_total_rub)} · Regular ${formatRub(currentPayload.data.total_rub)}`
              }
            >
              {currentPayload.data.items.map((item, idx) => (
                <List.Item
                  key={`cart-${item.nm_id}-${item.chrt_id}-${idx}`}
                  icon={item.image_url && isAllowedImageUrl(item.image_url) ? { source: item.image_url } : Icon.Cart}
                  title={item.name || `Article #${item.nm_id}`}
                  subtitle={[item.brand, item.size ? `Size ${item.size}` : undefined, `Qty ${item.quantity}`]
                    .filter(Boolean)
                    .join(" · ")}
                  accessories={[
                    ...(item.wallet_line_total_rub !== undefined
                      ? [{ tag: { value: formatRub(item.wallet_line_total_rub), color: Color.Purple } }]
                      : item.line_total_rub !== undefined
                        ? [{ tag: { value: formatRub(item.line_total_rub), color: Color.PrimaryText } }]
                        : item.price_snapshot_rub !== undefined
                          ? [
                              {
                                tag: {
                                  value: `Saved ${formatRub(item.price_snapshot_rub)}`,
                                  color: Color.SecondaryText,
                                },
                              },
                            ]
                          : [{ tag: { value: "Price N/A", color: Color.SecondaryText } }]),
                    ...(!item.in_stock ? [{ tag: { value: "Out of Stock", color: Color.Red } }] : []),
                  ]}
                  detail={
                    <List.Item.Detail markdown={buildCartItemMarkdown(item, currentPayload.data.wallet_discount_pct)} />
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Cart Item (Read-Only)">
                        <Action.Push
                          title="Inspect Product Details"
                          icon={Icon.Eye}
                          target={<ProductDetailView nmIdOrUrl={item.nm_id} initialTitle={item.name} />}
                        />
                        <Action.OpenInBrowser
                          title="Open Cart on Wildberries"
                          url="https://www.wildberries.ru/lk/basket"
                        />
                        <Action.OpenInBrowser title="Open Product Page" url={item.url} />
                        <Action.CopyToClipboard
                          title="Copy Product URL"
                          content={item.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      {sharedSections}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          </>
        )
      ) : null}

      {/* Favorites */}
      {currentPayload?.mode === "favorites" ? (
        currentPayload.data.items.length === 0 ? (
          <List.EmptyView
            icon={
              currentPayload.data.warnings?.length
                ? { source: Icon.ExclamationMark, tintColor: Color.Orange }
                : Icon.Heart
            }
            title={currentPayload.data.warnings?.length ? "Favorites Sync Reported a Warning" : "No Saved Favorites"}
            description={
              currentPayload.data.warnings?.length
                ? [
                    "No favorite items were returned, and Wildberries reported a sync notice:",
                    ...currentPayload.data.warnings,
                  ].join("\n\n")
                : "Your Wildberries favorites list is currently empty."
            }
            actions={
              <ActionPanel>
                <Action title="Refresh Favorites" icon={Icon.ArrowClockwise} onAction={triggerRefresh} />
                <Action.OpenInBrowser
                  title="Open Favorites on Wildberries"
                  url="https://www.wildberries.ru/lk/favorites"
                />
                {sessionSettingsSection}
              </ActionPanel>
            }
          />
        ) : (
          <>
            {renderNoticesSection("Favorites", currentPayload.data.warnings, "fav")}
            <List.Section
              title="Favorites"
              subtitle={`${currentPayload.data.total_items} saved${currentPayload.data.folders.length > 0 ? ` · ${currentPayload.data.folders.length} folders` : ""}`}
            >
              {currentPayload.data.items.map((item, idx) => (
                <List.Item
                  key={`fav-${item.nm_id}-${idx}`}
                  icon={item.image_url && isAllowedImageUrl(item.image_url) ? { source: item.image_url } : Icon.Heart}
                  title={item.name || `Article #${item.nm_id}`}
                  subtitle={[item.brand, item.folders?.join(", ")].filter(Boolean).join(" · ") || undefined}
                  accessories={[
                    ...(item.wallet_price_rub !== undefined
                      ? [{ tag: { value: formatRub(item.wallet_price_rub), color: Color.Purple } }]
                      : item.price_rub !== undefined
                        ? [{ tag: { value: formatRub(item.price_rub), color: Color.PrimaryText } }]
                        : []),
                    ...(item.in_stock === false ? [{ tag: { value: "Out of Stock", color: Color.Red } }] : []),
                  ]}
                  detail={
                    <List.Item.Detail markdown={buildFavoriteMarkdown(item, currentPayload.data.wallet_discount_pct)} />
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Favorite">
                        <Action.Push
                          title="Inspect Product Details"
                          icon={Icon.Eye}
                          target={<ProductDetailView nmIdOrUrl={item.nm_id} initialTitle={item.name} />}
                        />
                        <Action.OpenInBrowser title="Open on Wildberries" url={item.url} />
                        <Action.CopyToClipboard
                          title="Copy Product URL"
                          content={item.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      {sharedSections}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          </>
        )
      ) : null}

      {/* Account & Pickup Summary */}
      {currentPayload?.mode === "summary" ? (
        <>
          <List.Section title="Account & Loyalty">
            <List.Item
              key="summary-profile"
              icon={{ source: Icon.PersonCircle, tintColor: Color.Purple }}
              title={
                currentPayload.data.profile?.first_name
                  ? `Account: ${currentPayload.data.profile.first_name}`
                  : "Wildberries Account"
              }
              subtitle={currentPayload.data.grade?.loyalty_title || `Region dest ${currentPayload.data.dest}`}
              accessories={
                currentPayload.data.grade?.effective_wallet_discount_pct !== undefined
                  ? [
                      {
                        tag: {
                          value: `Wallet -${currentPayload.data.grade.effective_wallet_discount_pct}%`,
                          color: Color.Purple,
                        },
                      },
                    ]
                  : undefined
              }
              detail={<List.Item.Detail markdown={buildSummaryProfileMarkdown(currentPayload.data)} />}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Wildberries Account" url="https://www.wildberries.ru/lk" />
                  <Action.CopyToClipboard
                    title="Copy Region Dest ID"
                    content={String(currentPayload.data.dest)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  {sharedSections}
                </ActionPanel>
              }
            />
            <List.Item
              key="summary-balance"
              icon={{ source: Icon.BankNote, tintColor: Color.Green }}
              title="WB Wallet & Bonuses"
              subtitle={
                currentPayload.data.balance?.available_funds_rub !== undefined
                  ? formatRub(currentPayload.data.balance.available_funds_rub)
                  : "Read-only balance overview"
              }
              accessories={
                currentPayload.data.bonuses?.available_bonuses !== undefined
                  ? [{ tag: { value: `${currentPayload.data.bonuses.available_bonuses} pts`, color: Color.Blue } }]
                  : undefined
              }
              detail={<List.Item.Detail markdown={buildBalanceMarkdown(currentPayload.data)} />}
              actions={
                <ActionPanel>
                  <Action.OpenInBrowser title="Open Wildberries Account" url="https://www.wildberries.ru/lk" />
                  {sharedSections}
                </ActionPanel>
              }
            />
          </List.Section>

          <List.Section
            title="Saved Pickup Points & Addresses"
            subtitle={`${currentPayload.data.addresses?.count ?? 0} saved`}
          >
            {(currentPayload.data.addresses?.addresses ?? []).length === 0 ? (
              <List.Item
                key="summary-no-addr"
                icon={Icon.Pin}
                title="No Saved Pickup Points Returned"
                subtitle="Configure delivery pickup points on wildberries.ru"
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser title="Open Wildberries Account" url="https://www.wildberries.ru/lk" />
                    {sharedSections}
                  </ActionPanel>
                }
              />
            ) : (
              (currentPayload.data.addresses?.addresses ?? []).map((addr, idx) => (
                <List.Item
                  key={`addr-${addr.id}-${idx}`}
                  icon={addr.is_selected ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Pin}
                  title={addr.address}
                  subtitle={[addr.city, addr.type === "pickpoint" ? "Pickup Point" : "Courier"]
                    .filter(Boolean)
                    .join(" · ")}
                  accessories={addr.is_selected ? [{ tag: { value: "Selected", color: Color.Green } }] : undefined}
                  detail={<List.Item.Detail markdown={buildAddressMarkdown(addr)} />}
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard title="Copy Address" content={addr.address} concealed />
                      {addr.dest !== undefined ? (
                        <Action.CopyToClipboard
                          title="Copy Region Dest ID"
                          content={String(addr.dest)}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      ) : null}
                      <Action.OpenInBrowser title="Open Wildberries Account" url="https://www.wildberries.ru/lk" />
                      {sharedSections}
                    </ActionPanel>
                  }
                />
              ))
            )}
          </List.Section>
        </>
      ) : null}
    </List>
  );
}
