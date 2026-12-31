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
  await showHUD(`Copied ${label}`);
}

/** Loads the summary and announces what is new before the menu bar finishes its refresh. */
async function loadSummary() {
  const summary = await getTodaySummary();
  await notifyChanges(summary);
  return summary;
}

const COMMAND_TITLES = {
  "search-orders": "Search Orders",
  "search-products": "Search Products",
  "search-customers": "Search Customers",
  "sales-report": "Sales Report",
} as const;

/** Opens another command. It fails when the user has disabled that command, so say which one. */
async function launch(name: keyof typeof COMMAND_TITLES, context?: OrdersLaunchContext) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch {
    await showHUD(`Could not open "${COMMAND_TITLES[name]}". Make sure the command is enabled in Raycast Settings.`);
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
      <MenuBarExtra icon={MENU_BAR_ICON} tooltip="ikas: could not load today's sales" isLoading={isLoading}>
        <MenuBarExtra.Item title={error.message} icon={Icon.Warning} />
        <MenuBarExtra.Item
          title={needsSetup ? "Connect ikas Store" : "Try Again"}
          icon={needsSetup ? Icon.Plug : Icon.ArrowClockwise}
          onAction={needsSetup ? () => launch("search-orders") : revalidate}
        />
      </MenuBarExtra>
    );
  }

  const count = summary?.orders.length ?? 0;
  const countText = `${count}${summary?.truncated ? "+" : ""}`;
  const ordersWord = count === 1 && !summary?.truncated ? "order" : "orders";
  const revenue = summary ? formatRevenue(summary.revenue) : "";

  return (
    <MenuBarExtra
      icon={MENU_BAR_ICON}
      title={summary ? countText : undefined}
      tooltip={summary ? `ikas today: ${countText} ${ordersWord}, ${revenue}` : "ikas"}
      isLoading={isLoading}
    >
      {summary && (
        <MenuBarExtra.Section title="Today">
          <MenuBarExtra.Item
            title={`${countText} ${ordersWord}`}
            subtitle={revenue}
            icon={Icon.Cart}
            tooltip="Show today's orders. Hold ⌥ to copy the summary."
            onAction={() => launch("search-orders", { date: "today" })}
            alternate={
              <MenuBarExtra.Item
                title="Copy Today's Summary"
                icon={Icon.Clipboard}
                onAction={() => copy(`${countText} ${ordersWord}, ${revenue}`, "summary")}
              />
            }
          />
          <MenuBarExtra.Item
            title={`${summary.waitingShipment} ${summary.waitingShipment === 1 ? "order" : "orders"} waiting for shipment`}
            icon={summary.waitingShipment > 0 ? Icon.Box : Icon.CheckCircle}
            tooltip="Show orders waiting for shipment. Hold ⌥ to open the ikas admin."
            onAction={() => launch("search-orders", { packageStatus: "waiting" })}
            alternate={
              ordersPage ? (
                <MenuBarExtra.Item title="Open Orders in ikas" icon={Icon.Globe} onAction={() => open(ordersPage)} />
              ) : undefined
            }
          />
          {summary.requestCount > 0 && (
            <MenuBarExtra.Item
              title={`${summary.requestCount} cancellation and return ${summary.requestCount === 1 ? "request" : "requests"}`}
              icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
              tooltip="Show cancellation and return requests waiting for your answer."
              onAction={() => launch("search-orders", { packageStatus: "requests" })}
            />
          )}
        </MenuBarExtra.Section>
      )}
      {summary && summary.orders.length > 0 && (
        <MenuBarExtra.Section title="Recent Orders">
          {summary.orders.slice(0, LATEST_COUNT).map((order) => (
            <OrderMenu key={order.id} order={order} ordersPage={ordersPage} />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Search Orders"
          icon={Icon.MagnifyingGlass}
          shortcut={{ modifiers: ["cmd"], key: "f" }}
          onAction={() => launch("search-orders")}
        />
        <MenuBarExtra.Item
          title="Sales Report"
          icon={Icon.BarChart}
          shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
          onAction={() => launch("sales-report")}
        />
        <MenuBarExtra.Item
          title="Search Customers"
          icon={Icon.PersonCircle}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
          onAction={() => launch("search-customers")}
        />
        <MenuBarExtra.Item
          title="Search Products"
          icon={Icon.Box}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
          onAction={() => launch("search-products")}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        {admin && (
          <MenuBarExtra.Item
            title="Open ikas Admin"
            icon={Icon.Globe}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => open(admin)}
          />
        )}
        {storefrontUrl && (
          <MenuBarExtra.Item
            title="Open Storefront"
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
        title="Copy Order Number"
        icon={Icon.Clipboard}
        onAction={() => copy(number, "order number")}
      />
      {tracking?.trackingNumber && (
        <MenuBarExtra.Item
          title="Copy Tracking Number"
          subtitle={tracking.cargoCompany ?? undefined}
          icon={Icon.Clipboard}
          onAction={() => copy(tracking.trackingNumber ?? "", "tracking number")}
        />
      )}
      {tracking?.trackingLink && (
        <MenuBarExtra.Item
          title="Open Tracking Page"
          icon={Icon.Airplane}
          onAction={() => open(tracking.trackingLink ?? "")}
        />
      )}
      {phone && <MenuBarExtra.Item title="Copy Phone" icon={Icon.Phone} onAction={() => copy(phone, "phone")} />}
      {ordersPage && (
        <MenuBarExtra.Item title="Open Orders in ikas" icon={Icon.Globe} onAction={() => open(ordersPage)} />
      )}
    </MenuBarExtra.Submenu>
  );
}
