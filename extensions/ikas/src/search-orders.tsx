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
            title="Listedeki Siparişleri Kopyala"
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
      searchBarPlaceholder="Sipariş no, müşteri adı ya da e-posta"
      onSearchTextChange={setSearchText}
      throttle
      pagination={pagination}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Sipariş Durumu"
          value={filters.packageStatus ?? "all"}
          onChange={(value) => {
            const next = value === "all" ? undefined : (value as PackageFilter);
            setFilters((current) => (current.packageStatus === next ? current : { ...current, packageStatus: next }));
          }}
        >
          <List.Dropdown.Item title="Tüm Durumlar" value="all" icon={Icon.List} />
          <List.Dropdown.Item title="Kargo Bekleyenler" value="waiting" icon={Icon.Box} />
          <List.Dropdown.Item title="İptal ve İade Talepleri" value="requests" icon={Icon.ExclamationMark} />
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
            title={searchText || active.length ? "Sipariş bulunamadı" : "Henüz sipariş yok"}
            description={active.length ? `Filtreler: ${active.join(", ")}` : undefined}
            actions={<ActionPanel>{filterActions}</ActionPanel>}
          />
          <List.Section
            title={active.length ? active.join(" · ") : searchText ? "Sonuçlar" : "Son Siparişler"}
            subtitle={count != null ? `${count} sipariş` : undefined}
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
    <ActionPanel.Section title="Filtreler">
      <ActionPanel.Submenu
        title="Tarihe Göre Filtrele"
        icon={Icon.Calendar}
        shortcut={{ modifiers: ["cmd"], key: "d" }}
      >
        <Action title="Tüm Tarihler" icon={check(!filters.date)} onAction={() => set({ date: undefined })} />
        {(Object.keys(DATE_PRESETS) as DatePreset[]).map((preset) => (
          <Action
            key={preset}
            title={DATE_PRESETS[preset]}
            icon={check(filters.date === preset)}
            onAction={() => set({ date: preset })}
          />
        ))}
        <Action.Push
          title="Özel Aralık…"
          icon={check(typeof filters.date === "object")}
          target={<DateRangeForm onSubmit={(range) => set({ date: range })} />}
        />
      </ActionPanel.Submenu>
      <ActionPanel.Submenu
        title="Ödeme Durumuna Göre Filtrele"
        icon={Icon.CreditCard}
        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      >
        <Action
          title="Tüm Ödeme Durumları"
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
        <ActionPanel.Submenu
          title="Etikete Göre Filtrele"
          icon={Icon.Tag}
          shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
        >
          <Action title="Tüm Etiketler" icon={check(!filters.tag)} onAction={() => set({ tag: undefined })} />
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
          title="Satış Kanalına Göre Filtrele"
          icon={Icon.Store}
          // Not Common.Duplicate: on macOS that is ⌘D, which the date filter already uses.
          shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
        >
          <Action
            title="Tüm Satış Kanalları"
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
          title="Filtreleri Temizle"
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
        showToast({ style: Toast.Style.Failure, title: "Başlangıç tarihi bitiş tarihinden önce olmalı" });
        return false;
      }
      onSubmit({ from: from.getTime(), to: to.getTime() });
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Özel Tarih Aralığı"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Filtreyi Uygula" icon={Icon.Calendar} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.DatePicker title="Başlangıç" type={Form.DatePicker.Type.Date} {...itemProps.from} />
      <Form.DatePicker title="Bitiş" type={Form.DatePicker.Type.Date} {...itemProps.to} />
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
              title="Siparişi Göster"
              icon={Icon.Receipt}
              target={<OrderView order={order} storeName={storeName} merchantId={merchantId} onChanged={onChanged} />}
            />
            <Action
              title={showDetail ? "Paneli Gizle" : "Paneli Göster"}
              icon={Icon.Sidebar}
              shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
              onAction={toggleDetail}
            />
            <Action title="Paneldeki Alanları Seç" icon={Icon.Gear} onAction={openExtensionPreferences} />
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
          title="Sipariş Numarasını Kopyala"
          icon={Icon.Clipboard}
          content={order.orderNumber ?? ""}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        {tracking[0] && (
          <Action.CopyToClipboard
            title="Takip Numarasını Kopyala"
            icon={Icon.Clipboard}
            content={tracking[0].trackingNumber ?? ""}
            shortcut={{ modifiers: ["cmd", "opt"], key: "k" }}
          />
        )}
        {tracking[0]?.trackingLink && (
          <Action.OpenInBrowser
            title="Kargo Takip Sayfasını Aç"
            icon={Icon.Airplane}
            url={tracking[0].trackingLink}
            shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Müşteri">
        {order.shippingAddress && (
          <Action.CopyToClipboard
            title="Teslimat Adresini Kopyala"
            icon={Icon.Pin}
            content={formatAddress(order.shippingAddress)}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          />
        )}
        {phone && (
          <Action.CopyToClipboard
            title="Telefonu Kopyala"
            icon={Icon.Phone}
            content={phone}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          />
        )}
        {order.customer?.email && (
          <Action.CopyToClipboard
            title="E-postayı Kopyala"
            icon={Icon.Envelope}
            content={order.customer.email}
            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
          />
        )}
      </ActionPanel.Section>
      {admin && (
        <ActionPanel.Section>
          <Action.OpenInBrowser
            title="ikas'ta Siparişleri Aç"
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
      {show.showCustomer && <M.Label title="Müşteri" text={customerName(order)} />}
      {show.showTotal && <M.Label title="Toplam" text={formatMoney(order.totalFinalPrice, order.currencyCode)} />}
      {show.showItems && <M.Label title="Ürün" text={`${units} adet`} />}
      {show.showStatus && (
        <M.TagList title="Durum">
          <M.TagList.Item text={orderStatusText(order)} color={orderStatusColor(order)} />
        </M.TagList>
      )}
      {show.showPayment && (
        <M.TagList title="Ödeme">
          <M.TagList.Item
            text={paymentStatusText(order.orderPaymentStatus)}
            color={paymentStatusColor(order.orderPaymentStatus)}
          />
        </M.TagList>
      )}
      {show.showOrdered && <M.Label title="Sipariş Tarihi" text={formatDateTime(order.orderedAt)} />}
      {show.showPhone && phone && <M.Label title="Telefon" text={phone} />}
      {show.showEmail && order.customer?.email && <M.Label title="E-posta" text={order.customer.email} />}
      {show.showCity && place && <M.Label title="Şehir" text={place} />}
      {show.showTracking &&
        tracking.map((info) =>
          info.trackingLink ? (
            <M.Link
              key={info.packageNumber}
              title={info.cargoCompany ?? "Kargo Takibi"}
              text={info.trackingNumber ?? ""}
              target={info.trackingLink}
            />
          ) : (
            <M.Label
              key={info.packageNumber}
              title={info.cargoCompany ?? "Kargo Takibi"}
              text={info.trackingNumber ?? ""}
            />
          ),
        )}
      {show.showSalesChannel && order.salesChannel?.name && (
        <M.Label title="Satış Kanalı" text={order.salesChannel.name} />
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
      <M.TagList title="Durum">
        <M.TagList.Item text={orderStatusText(order)} color={orderStatusColor(order)} />
      </M.TagList>
      <M.TagList title="Ödeme">
        <M.TagList.Item
          text={paymentStatusText(order.orderPaymentStatus)}
          color={paymentStatusColor(order.orderPaymentStatus)}
        />
      </M.TagList>
      <M.Separator />
      <M.Label title="Toplam" text={formatMoney(order.totalFinalPrice, order.currencyCode)} />
      <M.Separator />
      <M.Label title="Müşteri" text={customerName(order)} />
      {phone && <M.Label title="Telefon" text={phone} />}
      {order.customer?.email && <M.Label title="E-posta" text={order.customer.email} />}
      {place && <M.Label title="Şehir" text={place} />}
      {tracking.map((info) =>
        info.trackingLink ? (
          <M.Link
            key={info.packageNumber}
            title={info.cargoCompany ?? "Kargo Takibi"}
            text={info.trackingNumber ?? ""}
            target={info.trackingLink}
          />
        ) : (
          <M.Label
            key={info.packageNumber}
            title={info.cargoCompany ?? "Kargo Takibi"}
            text={info.trackingNumber ?? ""}
          />
        ),
      )}
      <M.Separator />
      <M.Label title="Sipariş Tarihi" text={formatDateTime(order.orderedAt)} />
      {order.salesChannel?.name && <M.Label title="Satış Kanalı" text={order.salesChannel.name} />}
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
    ["|   | Ürün | Adet | Fiyat |", "|:-:|:--|:-:|--:|", ...rows].join("\n"),
    order.note ? `> ${md(order.note)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle={`Sipariş #${order.orderNumber ?? "-"}`}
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
