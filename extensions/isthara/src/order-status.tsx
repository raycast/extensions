import { Color, Icon, Keyboard, MenuBarExtra } from "@raycast/api";
import { openCommand } from "./lib/errors";
import { useCachedPromise } from "@raycast/utils";
import { getOrders, getPoints } from "./lib/api";
import { rupees } from "./lib/format";
import { ParsedOrder, STATE_LABEL, isActive, parseOrder, stateIcon } from "./lib/orders";
import { getSession } from "./lib/session";

// Only on screen while an order is being made or waiting at the counter. The rest of the time
// it renders nothing, so Raycast hides it.

async function load(): Promise<{ active: ParsedOrder[]; points?: number }> {
  const session = await getSession();
  if (!session) return { active: [] };
  const orders = (await getOrders(session.token, session.userId, 0, 5)).map(parseOrder).filter((o) => isActive(o));
  if (!orders.length) return { active: [] };
  const points = await getPoints(session.token, session.userId).catch(() => undefined);
  return { active: orders, points };
}

const go = (name: string) => () => openCommand(name);

export default function Command() {
  // Runs every 2 minutes in the background: a failed refresh keeps the last result instead of toasting each time.
  const { data, isLoading } = useCachedPromise(load, [], { keepPreviousData: true, onError: () => undefined });
  const active = data?.active ?? [];
  if (!active.length) return isLoading && !data ? <MenuBarExtra isLoading /> : null;

  // Ready beats preparing: that's the one you need to go and get.
  const lead = active.find((o) => o.state === "ready") ?? active[0];
  return (
    <MenuBarExtra
      icon={{
        source: lead.state === "ready" ? Icon.CheckCircle : Icon.Clock,
        tintColor: lead.state === "ready" ? Color.Green : undefined,
      }}
      title={`${STATE_LABEL[lead.state]} · #${lead.number}`}
      tooltip={`Isthara order #${lead.number}`}
      isLoading={isLoading}
    >
      {active.map((o) => (
        <MenuBarExtra.Section key={o.id} title={`#${o.number}${o.foodCourt ? ` · ${o.foodCourt}` : ""}`}>
          {o.vendors.map((v) => (
            <MenuBarExtra.Item
              key={v.name}
              icon={stateIcon(v.state)}
              title={v.name}
              subtitle={`${STATE_LABEL[v.state]} · ${v.items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(", ")}`}
              tooltip={v.items.map((i) => `${i.qty} × ${i.name}`).join("\n")}
              onAction={go("orders")}
            />
          ))}
        </MenuBarExtra.Section>
      ))}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="My Orders"
          icon={Icon.Receipt}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={go("orders")}
        />
        <MenuBarExtra.Item
          title="View Cart"
          icon={Icon.Cart}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "b" }, Windows: { modifiers: ["ctrl"], key: "b" } }}
          onAction={go("cart")}
        />
        <MenuBarExtra.Item
          title="Order Food"
          icon={Icon.MagnifyingGlass}
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={go("order-food")}
        />
        {data?.points !== undefined ? (
          <MenuBarExtra.Item title={`${rupees(data.points)} in points`} icon={Icon.Coins} />
        ) : null}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
