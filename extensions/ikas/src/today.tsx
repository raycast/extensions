import { Clipboard, Color, Icon, Keyboard, launchCommand, LaunchType, MenuBarExtra, open, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getMerchant, getStorefrontUrl, getTodaySummary, type Order } from "./lib/api";
import { notifyChanges } from "./lib/notify";
import type { OrdersLaunchContext } from "./lib/filters";
import { IkasError } from "./lib/ikas";
import {
  activeTracking,
  adminOrdersUrl,
  adminUrl,
  customerName,
  formatMoney,
  formatRevenue,
  formatTime,
  orderStatusText,
} from "./lib/format";

const LATEST_COUNT = 10;
/** Monochrome, tinted to the menu bar text color so it looks right in light and dark mode. */
const MENU_BAR_ICON = { source: "menubar-icon.png", tintColor: Color.PrimaryText };

async function copy(text: string, label: string) {
  await Clipboard.copy(text);
  await showHUD(`${label} kopyalandı`);
}

/** Loads the summary and announces what is new before the menu bar finishes its refresh. */
async function loadSummary() {
  const summary = await getTodaySummary();
  await notifyChanges(summary);
  return summary;
}

const COMMAND_TITLES = {
  "search-orders": "Sipariş Ara",
  "search-products": "Ürün Ara",
  "search-customers": "Müşteri Ara",
  "sales-report": "Satış Raporu",
} as const;

/** Opens another command. It fails when the user has disabled that command, so say which one. */
async function launch(name: keyof typeof COMMAND_TITLES, context?: OrdersLaunchContext) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch {
    await showHUD(`"${COMMAND_TITLES[name]}" açılamadı. Raycast ayarlarında komutun açık olduğundan emin ol.`);
  }
}

export default function Today() {
  const { data: summary, isLoading, error, revalidate } = useCachedPromise(loadSummary, []);
  const { data: merchant } = useCachedPromise(getMerchant, []);
  const { data: storefrontUrl } = useCachedPromise(getStorefrontUrl, [merchant?.storeName], {
    execute: merchant !== undefined,
  });
  const admin = adminUrl(merchant?.storeName);
  const ordersPage = adminOrdersUrl(merchant?.storeName);

  if (error) {
    const needsSetup = error instanceof IkasError && (error.kind === "setup" || error.kind === "auth");
    return (
      <MenuBarExtra icon={MENU_BAR_ICON} tooltip="ikas: bugünün satışları yüklenemedi" isLoading={isLoading}>
        <MenuBarExtra.Item title={error.message} icon={Icon.Warning} />
        <MenuBarExtra.Item
          title={needsSetup ? "ikas Mağazasını Bağla" : "Tekrar Dene"}
          icon={needsSetup ? Icon.Plug : Icon.ArrowClockwise}
          onAction={needsSetup ? () => launch("search-orders") : revalidate}
        />
      </MenuBarExtra>
    );
  }

  const count = summary?.orders.length ?? 0;
  const countText = `${count}${summary?.truncated ? "+" : ""}`;
  const revenue = summary ? formatRevenue(summary.revenue) : "";

  return (
    <MenuBarExtra
      icon={MENU_BAR_ICON}
      title={summary ? countText : undefined}
      tooltip={summary ? `ikas bugün: ${countText} sipariş, ${revenue}` : "ikas"}
      isLoading={isLoading}
    >
      {summary && (
        <MenuBarExtra.Section title="Bugün">
          <MenuBarExtra.Item
            title={`${countText} sipariş`}
            subtitle={revenue}
            icon={Icon.Cart}
            tooltip="Bugünün siparişlerini göster. Özeti kopyalamak için ⌥ tuşuna bas."
            onAction={() => launch("search-orders", { date: "today" })}
            alternate={
              <MenuBarExtra.Item
                title="Bugünün Özetini Kopyala"
                icon={Icon.Clipboard}
                onAction={() => copy(`${countText} sipariş, ${revenue}`, "Özet")}
              />
            }
          />
          <MenuBarExtra.Item
            title={`${summary.waitingShipment} sipariş kargo bekliyor`}
            icon={summary.waitingShipment > 0 ? Icon.Box : Icon.CheckCircle}
            tooltip="Kargo bekleyen siparişleri göster. ikas panelini açmak için ⌥ tuşuna bas."
            onAction={() => launch("search-orders", { packageStatus: "waiting" })}
            alternate={
              ordersPage ? (
                <MenuBarExtra.Item title="ikas'ta Siparişleri Aç" icon={Icon.Globe} onAction={() => open(ordersPage)} />
              ) : undefined
            }
          />
          {summary.requestCount > 0 && (
            <MenuBarExtra.Item
              title={`${summary.requestCount} iptal ve iade talebi`}
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
              tooltip="Yanıt bekleyen iptal ve iade taleplerini göster."
              onAction={() => launch("search-orders", { packageStatus: "requests" })}
            />
          )}
        </MenuBarExtra.Section>
      )}
      {summary && summary.orders.length > 0 && (
        <MenuBarExtra.Section title="Son Siparişler">
          {summary.orders.slice(0, LATEST_COUNT).map((order) => (
            <OrderMenu key={order.id} order={order} ordersPage={ordersPage} />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Sipariş Ara"
          icon={Icon.MagnifyingGlass}
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={() => launch("search-orders")}
        />
        <MenuBarExtra.Item
          title="Satış Raporu"
          icon={Icon.BarChart}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={() => launch("sales-report")}
        />
        <MenuBarExtra.Item
          title="Müşteri Ara"
          icon={Icon.PersonCircle}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          onAction={() => launch("search-customers")}
        />
        <MenuBarExtra.Item
          title="Ürün Ara"
          icon={Icon.Box}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={() => launch("search-products")}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {admin && (
          <MenuBarExtra.Item
            title="ikas Panelini Aç"
            icon={Icon.Globe}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => open(admin)}
          />
        )}
        {storefrontUrl && (
          <MenuBarExtra.Item
            title="Mağazayı Aç"
            icon={Icon.House}
            shortcut={{ modifiers: ["cmd", "opt"], key: "o" }}
            onAction={() => open(storefrontUrl)}
          />
        )}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}

function OrderMenu({ order, ordersPage }: { order: Order; ordersPage: string | undefined }) {
  const number = order.orderNumber ?? "-";
  const tracking = activeTracking(order)[0];
  const phone = order.customer?.phone || order.shippingAddress?.phone;

  return (
    <MenuBarExtra.Submenu
      title={`#${number}  ${customerName(order)}  ·  ${formatMoney(order.totalFinalPrice, order.currencyCode)}  ·  ${formatTime(order.orderedAt)}`}
    >
      <MenuBarExtra.Item title={orderStatusText(order)} />
      <MenuBarExtra.Item
        title="Sipariş Numarasını Kopyala"
        icon={Icon.Clipboard}
        onAction={() => copy(number, "Sipariş numarası")}
      />
      {tracking?.trackingNumber && (
        <MenuBarExtra.Item
          title="Takip Numarasını Kopyala"
          subtitle={tracking.cargoCompany ?? undefined}
          icon={Icon.Clipboard}
          onAction={() => copy(tracking.trackingNumber ?? "", "Takip numarası")}
        />
      )}
      {tracking?.trackingLink && (
        <MenuBarExtra.Item
          title="Kargo Takip Sayfasını Aç"
          icon={Icon.Airplane}
          onAction={() => open(tracking.trackingLink ?? "")}
        />
      )}
      {phone && (
        <MenuBarExtra.Item title="Telefonu Kopyala" icon={Icon.Phone} onAction={() => copy(phone, "Telefon")} />
      )}
      {ordersPage && (
        <MenuBarExtra.Item title="ikas'ta Siparişleri Aç" icon={Icon.Globe} onAction={() => open(ordersPage)} />
      )}
    </MenuBarExtra.Submenu>
  );
}
