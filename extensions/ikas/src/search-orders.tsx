import {
  Action,
  ActionPanel,
  Detail,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
  type LaunchProps,
} from "@raycast/api";
import { FormValidation, useCachedPromise, useCachedState, useForm } from "@raycast/utils";
import { useState, type ReactNode } from "react";
import { DisconnectAction, RequireConnection } from "./components/connect";
import { OrderWriteActions } from "./components/order-actions";
import { ErrorView } from "./components/error-view";
import { getMerchant, listOrderTags, listSalesChannels, searchOrders, type NamedItem, type Order } from "./lib/api";
import {
  DATE_PRESETS,
  describeFilters,
  hasFilters,
  PACKAGE_STATUS_GROUPS,
  PACKAGE_STATUSES,
  PAYMENT_STATUSES,
  type DatePreset,
  type OrderFilters,
  type OrdersLaunchContext,
  type PackageFilter,
} from "./lib/filters";
import {
  activeTracking,
  adminOrdersUrl,
  customerName,
  formatAddress,
  formatDateTime,
  formatMoney,
  imageUrl,
  md,
  orderStatusColor,
  orderStatusText,
  paymentStatusColor,
  paymentStatusText,
} from "./lib/format";

export default function Command(props: LaunchProps<{ launchContext?: OrdersLaunchContext }>) {
  const context = props.launchContext ?? {};
  return (
    <RequireConnection>
      <SearchOrders initialFilters={{ packageStatus: context.packageStatus, date: context.date }} />
    </RequireConnection>
  );
}

type SetFilters = (update: (filters: OrderFilters) => OrderFilters) => void;

/** Also opened from Search Customers with that customer's filter set. */
export function SearchOrders({ initialFilters }: { initialFilters: OrderFilters }) {
  const [searchText, setSearchText] = useState("");
  const [filters, setFilters] = useState<OrderFilters>(initialFilters);
  const [count, setCount] = useState<number>();
  const [showDetail, setShowDetail] = useCachedState("orders-show-detail", true);

  const {
    data: orders,
    isLoading,
    error,
    revalidate,
    pagination,
  } = useCachedPromise(
    (search: string, active: OrderFilters) =>
      async ({ page }: { page: number }) => {
        const result = await searchOrders(search, active, page + 1);
        if (page === 0) setCount(result.count);
        return { data: result.orders, hasMore: result.hasNext };
      },
    [searchText, filters],
    { keepPreviousData: true },
  );
  const { data: merchant } = useCachedPromise(getMerchant, []);
  // Tags and sales channels differ per store, so their filter options are loaded from ikas.
  const { data: tags } = useCachedPromise(listOrderTags, [], { onError: () => undefined });
  const { data: channels } = useCachedPromise(listSalesChannels, [], { onError: () => undefined });

  const active = describeFilters(filters);
  const filterActions = (
    <>
      {(orders?.length ?? 0) > 0 && (
        <ActionPanel.Section>
          <Action.CopyToClipboard
            title="Copy Listed Orders"
            icon={Icon.CopyClipboard}
            content={ordersAsText(orders ?? [])}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
          />
        </ActionPanel.Section>
      )}
      <FilterActions filters={filters} setFilters={setFilters} tags={tags ?? []} channels={channels ?? []} />
    </>
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && !error && (orders?.length ?? 0) > 0}
      searchBarPlaceholder="Order number, customer name or email"
      onSearchTextChange={setSearchText}
      throttle
      pagination={pagination}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Order Status"
          value={filters.packageStatus ?? "all"}
          onChange={(value) => {
            const next = value === "all" ? undefined : (value as PackageFilter);
            setFilters((current) => (current.packageStatus === next ? current : { ...current, packageStatus: next }));
          }}
        >
          <List.Dropdown.Item title="All Statuses" value="all" icon={Icon.List} />
          <List.Dropdown.Item title="Waiting for Shipment" value="waiting" icon={Icon.Box} />
          <List.Dropdown.Item title="Cancellation and Return Requests" value="requests" icon={Icon.ExclamationMark} />
          {PACKAGE_STATUS_GROUPS.map((group) => (
            <List.Dropdown.Section key={group.title} title={group.title}>
              {group.statuses.map((status) => (
                <List.Dropdown.Item key={status} title={PACKAGE_STATUSES[status]} value={status} />
              ))}
            </List.Dropdown.Section>
          ))}
        </List.Dropdown>
      }
    >
      {error ? (
        <ErrorView error={error} onReconnected={revalidate} />
      ) : (
        <>
          <List.EmptyView
            icon={active.length ? Icon.Filter : searchText ? Icon.MagnifyingGlass : Icon.Tray}
            title={searchText || active.length ? "No orders found" : "No orders yet"}
            description={active.length ? `Filters: ${active.join(", ")}` : undefined}
            actions={<ActionPanel>{filterActions}</ActionPanel>}
          />
          <List.Section
            title={active.length ? active.join(" · ") : searchText ? "Results" : "Recent Orders"}
            subtitle={count != null ? `${count} ${count === 1 ? "order" : "orders"}` : undefined}
          >
            {(orders ?? []).map((order) => (
              <OrderItem
                key={order.id}
                order={order}
                storeName={merchant?.storeName}
                merchantId={merchant?.id}
                showDetail={showDetail}
                toggleDetail={() => setShowDetail((value) => !value)}
                onChanged={revalidate}
                filterActions={filterActions}
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function FilterActions({
  filters,
  setFilters,
  tags,
  channels,
}: {
  filters: OrderFilters;
  setFilters: SetFilters;
  tags: NamedItem[];
  channels: NamedItem[];
}) {
  const set = (patch: Partial<OrderFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const check = (selected: boolean) => (selected ? Icon.CheckCircle : Icon.Circle);

  return (
    <ActionPanel.Section title="Filters">
      <ActionPanel.Submenu title="Filter by Date" icon={Icon.Calendar} shortcut={{ modifiers: ["cmd"], key: "d" }}>
        <Action title="All Dates" icon={check(!filters.date)} onAction={() => set({ date: undefined })} />
        {(Object.keys(DATE_PRESETS) as DatePreset[]).map((preset) => (
          <Action
            key={preset}
            title={DATE_PRESETS[preset]}
            icon={check(filters.date === preset)}
            onAction={() => set({ date: preset })}
          />
        ))}
        <Action.Push
          title="Custom Range…"
          icon={check(typeof filters.date === "object")}
          target={<DateRangeForm onSubmit={(range) => set({ date: range })} />}
        />
      </ActionPanel.Submenu>
      <ActionPanel.Submenu
        title="Filter by Payment Status"
        icon={Icon.CreditCard}
        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      >
        <Action
          title="All Payment Statuses"
          icon={check(!filters.paymentStatus)}
          onAction={() => set({ paymentStatus: undefined })}
        />
        {(Object.keys(PAYMENT_STATUSES) as (keyof typeof PAYMENT_STATUSES)[]).map((status) => (
          <Action
            key={status}
            title={PAYMENT_STATUSES[status]}
            icon={check(filters.paymentStatus === status)}
            onAction={() => set({ paymentStatus: status })}
          />
        ))}
      </ActionPanel.Submenu>
      {tags.length > 0 && (
        <ActionPanel.Submenu title="Filter by Tag" icon={Icon.Tag} shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}>
          <Action title="All Tags" icon={check(!filters.tag)} onAction={() => set({ tag: undefined })} />
          {tags.map((tag) => (
            <Action
              key={tag.id}
              title={tag.name}
              icon={check(filters.tag?.id === tag.id)}
              onAction={() => set({ tag: { id: tag.id, name: tag.name } })}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {channels.length > 1 && (
        <ActionPanel.Submenu
          title="Filter by Sales Channel"
          icon={Icon.Store}
          // Not Common.Duplicate: on macOS that is ⌘D, which the date filter already uses.
          shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
        >
          <Action
            title="All Sales Channels"
            icon={check(!filters.salesChannel)}
            onAction={() => set({ salesChannel: undefined })}
          />
          {channels.map((channel) => (
            <Action
              key={channel.id}
              title={channel.name}
              icon={check(filters.salesChannel?.id === channel.id)}
              onAction={() => set({ salesChannel: { id: channel.id, name: channel.name } })}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {hasFilters(filters) && (
        <Action
          title="Clear Filters"
          icon={Icon.XMarkCircle}
          shortcut={Keyboard.Shortcut.Common.RemoveAll}
          onAction={() => setFilters(() => ({}))}
        />
      )}
    </ActionPanel.Section>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

function DateRangeForm({ onSubmit }: { onSubmit: (range: { from: number; to: number }) => void }) {
  const { pop } = useNavigation();
  const today = new Date();
  const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

  const { handleSubmit, itemProps } = useForm<{ from: Date | null; to: Date | null }>({
    initialValues: { from: new Date(today.getTime() - 6 * DAY_MS), to: today },
    validation: {
      from: FormValidation.Required,
      to: FormValidation.Required,
    },
    onSubmit(values) {
      if (!values.from || !values.to) return false;
      const from = startOf(values.from);
      // The next calendar day's midnight, not +24 hours: a daylight saving day is 23 or 25 hours long.
      const to = new Date(values.to.getFullYear(), values.to.getMonth(), values.to.getDate() + 1);
      if (from.getTime() >= to.getTime()) {
        showToast({ style: Toast.Style.Failure, title: "The start date must be before the end date" });
        return false;
      }
      onSubmit({ from: from.getTime(), to: to.getTime() });
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Custom Date Range"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Filter" icon={Icon.Calendar} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.DatePicker title="From" type={Form.DatePicker.Type.Date} {...itemProps.from} />
      <Form.DatePicker title="To" type={Form.DatePicker.Type.Date} {...itemProps.to} />
    </Form>
  );
}

function OrderItem({
  order,
  storeName,
  merchantId,
  showDetail,
  toggleDetail,
  onChanged,
  filterActions,
}: {
  order: Order;
  storeName: string | null | undefined;
  merchantId: string | undefined;
  showDetail: boolean;
  toggleDetail: () => void;
  onChanged: () => void;
  filterActions: ReactNode;
}) {
  return (
    <List.Item
      title={`#${order.orderNumber ?? "-"}`}
      subtitle={customerName(order)}
      keywords={[order.customer?.email ?? "", order.orderNumber ?? ""]}
      // With the detail panel open the list is narrow, so the status shrinks to a colored dot
      // and the price moves to the panel. Without it, everything fits on the row.
      icon={{
        value: { source: Icon.CircleFilled, tintColor: orderStatusColor(order) },
        tooltip: orderStatusText(order),
      }}
      accessories={
        showDetail
          ? []
          : [
              { tag: { value: orderStatusText(order), color: orderStatusColor(order) } },
              { text: formatMoney(order.totalFinalPrice, order.currencyCode) },
              { text: formatDateTime(order.orderedAt) },
            ]
      }
      // A short summary, metadata only: with markdown as well Raycast splits the panel in two.
      // Items, images and the rest live in the full view behind Show Order.
      detail={
        <List.Item.Detail
          metadata={
            <List.Item.Detail.Metadata>
              <OrderSummary order={order} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push
              title="Show Order"
              icon={Icon.Receipt}
              target={<OrderView order={order} storeName={storeName} merchantId={merchantId} onChanged={onChanged} />}
            />
            <Action
              title={showDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
              onAction={toggleDetail}
            />
            <Action title="Choose Detail Fields" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>
          <OrderActions order={order} storeName={storeName} />
          <OrderWriteActions order={order} onChanged={onChanged} />
          {filterActions}
          <ActionPanel.Section>
            <DisconnectAction />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function OrderActions({ order, storeName }: { order: Order; storeName: string | null | undefined }) {
  const tracking = activeTracking(order);
  const phone = order.customer?.phone || order.shippingAddress?.phone;
  const admin = adminOrdersUrl(storeName);

  return (
    <>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Order Number"
          icon={Icon.Clipboard}
          content={order.orderNumber ?? ""}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        {tracking[0] && (
          <Action.CopyToClipboard
            title="Copy Tracking Number"
            icon={Icon.Clipboard}
            content={tracking[0].trackingNumber ?? ""}
            shortcut={{ modifiers: ["cmd", "opt"], key: "k" }}
          />
        )}
        {tracking[0]?.trackingLink && (
          <Action.OpenInBrowser
            title="Open Tracking Page"
            icon={Icon.Airplane}
            url={tracking[0].trackingLink}
            shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Customer">
        {order.shippingAddress && (
          <Action.CopyToClipboard
            title="Copy Shipping Address"
            icon={Icon.Pin}
            content={formatAddress(order.shippingAddress)}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          />
        )}
        {phone && (
          <Action.CopyToClipboard
            title="Copy Phone"
            icon={Icon.Phone}
            content={phone}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          />
        )}
        {order.customer?.email && (
          <Action.CopyToClipboard
            title="Copy Email"
            icon={Icon.Envelope}
            content={order.customer.email}
            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
          />
        )}
      </ActionPanel.Section>
      {admin && (
        <ActionPanel.Section>
          <Action.OpenInBrowser
            // eslint-disable-next-line @raycast/prefer-title-case -- ikas writes its name in lowercase
            title="Open Orders in ikas"
            icon={Icon.Globe}
            url={admin}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        </ActionPanel.Section>
      )}
    </>
  );
}

/**
 * The list panel. Which rows it shows is chosen in the extension's preferences, not the
 * command's, because Search Customers opens this list too.
 */
function OrderSummary({ order }: { order: Order }) {
  const M = Detail.Metadata;
  const show = getPreferenceValues<Preferences>();
  const units = order.orderLineItems.filter((item) => !item.deleted).reduce((sum, item) => sum + item.quantity, 0);
  const phone = order.customer?.phone || order.shippingAddress?.phone;
  const address = order.shippingAddress;
  const place = address ? [address.district?.name, address.city?.name].filter(Boolean).join(" / ") : "";
  const tracking = activeTracking(order);

  return (
    <>
      {show.showCustomer && <M.Label title="Customer" text={customerName(order)} />}
      {show.showTotal && <M.Label title="Total" text={formatMoney(order.totalFinalPrice, order.currencyCode)} />}
      {show.showItems && <M.Label title="Items" text={String(units)} />}
      {show.showStatus && (
        <M.TagList title="Status">
          <M.TagList.Item text={orderStatusText(order)} color={orderStatusColor(order)} />
        </M.TagList>
      )}
      {show.showPayment && (
        <M.TagList title="Payment">
          <M.TagList.Item
            text={paymentStatusText(order.orderPaymentStatus)}
            color={paymentStatusColor(order.orderPaymentStatus)}
          />
        </M.TagList>
      )}
      {show.showOrdered && <M.Label title="Ordered" text={formatDateTime(order.orderedAt)} />}
      {show.showPhone && phone && <M.Label title="Phone" text={phone} />}
      {show.showEmail && order.customer?.email && <M.Label title="Email" text={order.customer.email} />}
      {show.showCity && place && <M.Label title="City" text={place} />}
      {show.showTracking &&
        tracking.map((info) =>
          info.trackingLink ? (
            <M.Link
              key={info.packageNumber}
              title={info.cargoCompany ?? "Tracking"}
              text={info.trackingNumber ?? ""}
              target={info.trackingLink}
            />
          ) : (
            <M.Label
              key={info.packageNumber}
              title={info.cargoCompany ?? "Tracking"}
              text={info.trackingNumber ?? ""}
            />
          ),
        )}
      {show.showSalesChannel && order.salesChannel?.name && (
        <M.Label title="Sales Channel" text={order.salesChannel.name} />
      )}
    </>
  );
}

/**
 * Sidebar of the full order view, gray label on the left and value on the right.
 * Ordered by what a merchant looks for first: state, total, who bought it, then the rest.
 * The full address is left out because a label cuts long text; Copy Shipping Address has it.
 */
function OrderFacts({ order }: { order: Order }) {
  const M = Detail.Metadata;
  const tracking = activeTracking(order);
  const phone = order.customer?.phone || order.shippingAddress?.phone;
  const address = order.shippingAddress;
  const place = address ? [address.district?.name, address.city?.name].filter(Boolean).join(" / ") : "";
  return (
    <>
      <M.TagList title="Status">
        <M.TagList.Item text={orderStatusText(order)} color={orderStatusColor(order)} />
      </M.TagList>
      <M.TagList title="Payment">
        <M.TagList.Item
          text={paymentStatusText(order.orderPaymentStatus)}
          color={paymentStatusColor(order.orderPaymentStatus)}
        />
      </M.TagList>
      <M.Separator />
      <M.Label title="Total" text={formatMoney(order.totalFinalPrice, order.currencyCode)} />
      <M.Separator />
      <M.Label title="Customer" text={customerName(order)} />
      {phone && <M.Label title="Phone" text={phone} />}
      {order.customer?.email && <M.Label title="Email" text={order.customer.email} />}
      {place && <M.Label title="City" text={place} />}
      {tracking.map((info) =>
        info.trackingLink ? (
          <M.Link
            key={info.packageNumber}
            title={info.cargoCompany ?? "Tracking"}
            text={info.trackingNumber ?? ""}
            target={info.trackingLink}
          />
        ) : (
          <M.Label key={info.packageNumber} title={info.cargoCompany ?? "Tracking"} text={info.trackingNumber ?? ""} />
        ),
      )}
      <M.Separator />
      <M.Label title="Ordered" text={formatDateTime(order.orderedAt)} />
      {order.salesChannel?.name && <M.Label title="Sales Channel" text={order.salesChannel.name} />}
    </>
  );
}

function itemName(item: Order["orderLineItems"][number]): string {
  const values = (item.variant.variantValues ?? []).map((v) => v.variantValueName).filter(Boolean);
  return item.variant.name + (values.length ? ` (${values.join(" / ")})` : "");
}

/** Full order view: items with their images on the left, the facts in the sidebar on the right. */
function OrderView({
  order,
  storeName,
  merchantId,
  onChanged,
}: {
  order: Order;
  storeName: string | null | undefined;
  merchantId: string | undefined;
  onChanged: () => void;
}) {
  const { pop } = useNavigation();
  // The order shown here is a snapshot, so after a change go back to the refreshed list.
  const changed = () => {
    onChanged();
    pop();
  };
  const rows = order.orderLineItems
    .filter((item) => !item.deleted)
    .map((item) => {
      const image = imageUrl(merchantId, item.variant.mainImageId);
      const thumb = image ? `![](${image}?raycast-width=48&raycast-height=48)` : "";
      const price = item.finalPrice != null ? formatMoney(item.finalPrice, order.currencyCode) : "";
      return `| ${thumb} | ${md(itemName(item))} | ${item.quantity} | ${price} |`;
    });
  const markdown = [
    `## #${md(order.orderNumber ?? "-")}  ${md(customerName(order))}`,
    ["|   | Item | Qty | Price |", "|:-:|:--|:-:|--:|", ...rows].join("\n"),
    order.note ? `> ${md(order.note)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={`Order #${order.orderNumber ?? "-"}`}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <OrderFacts order={order} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <OrderActions order={order} storeName={storeName} />
          <OrderWriteActions order={order} onChanged={changed} />
        </ActionPanel>
      }
    />
  );
}

/** One block per order, for pasting into a message to a courier or a teammate. */
function ordersAsText(orders: Order[]): string {
  return orders
    .map((order) => {
      const address = order.shippingAddress;
      const items = order.orderLineItems
        .filter((item) => !item.deleted)
        .map((item) => `  ${item.quantity} x ${itemName(item)}`);
      return [
        `#${order.orderNumber ?? "-"}  ${customerName(order)}  ${formatMoney(order.totalFinalPrice, order.currencyCode)}`,
        address ? `  ${formatAddress(address).split("\n").join(", ")}` : "",
        ...items,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
}
