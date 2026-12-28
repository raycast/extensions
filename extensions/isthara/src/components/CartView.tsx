import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import {
  deliveryOnly,
  OrderType,
  getCart,
  getFoodCourt,
  getPoints,
  orderTypeTitle,
  orderTypesOf,
  setOrderType,
} from "../lib/api";
import { cartTotal, changeCart, withQuantity } from "../lib/cart";
import { friendlyCourtName } from "../lib/foodcourts";
import { openCommand, showError } from "../lib/errors";
import { clean, rupees } from "../lib/format";
import { useVendors } from "../lib/hooks";
import { closedSet } from "../lib/vendors";
import { WEBSITE_CART, payOnWebsite, placeOrder } from "../lib/order";
import { Session } from "../lib/session";
import { choicesLabel, lineId } from "../lib/options";
import { Cart, CartItem } from "../lib/types";
import { LogOutAction, useAuth } from "./Authenticated";
import { OrdersView } from "./OrdersView";

type CartData = { cart: Cart | null; points: number; orderTypes: OrderType[]; deliveryOnlyCourt: boolean };

async function loadCart(session: Session): Promise<CartData> {
  const [cart, points] = await Promise.all([
    getCart(session.token, session.userId),
    getPoints(session.token, session.userId),
  ]);
  const court =
    cart?.foodCourtId && cart.itemsList.length
      ? await getFoodCourt(cart.foodCourtId).catch(() => undefined)
      : undefined;
  return {
    cart,
    points,
    deliveryOnlyCourt: !!court && deliveryOnly(court),
    orderTypes: court ? orderTypesOf(court) : [],
  };
}

const ORDER_TYPE_ICON: Record<OrderType, Icon> = { DINE_IN: Icon.MugSteam, PICK_UP: Icon.Box };

/** `navigationTitle` only where the cart is pushed: at the root of View Cart, Raycast shows the command's title. */
export function CartView({ navigationTitle }: { navigationTitle?: string }) {
  const { push } = useNavigation();
  const { session: s } = useAuth();
  const data = usePromise(loadCart, [s], {
    onError: async (e) => {
      await showError("Couldn't load your cart", e);
    },
  });
  const ordering = useRef(false);

  const cart = data.data?.cart;
  const points = data.data?.points ?? 0;
  const orderTypes = data.data?.orderTypes ?? [];
  const orderType: OrderType = cart?.orderType === "PICK_UP" ? "PICK_UP" : "DINE_IN";
  const items = cart?.itemsList ?? [];
  const total = cartTotal(cart);
  const deliveryOnlyCourt = data.data?.deliveryOnlyCourt ?? false;
  const delivery = deliveryOnlyCourt || cart?.orderType === "DELIVERY";
  const enough = points + 0.01 >= total;
  const vendors = useVendors(cart?.foodCourtId && items.length ? [cart.foodCourtId] : []);
  const closed = closedSet(vendors.data);

  /** Whether the instruction was saved, so the form stays open with the text when it wasn't. */
  async function setNote(line: CartItem, note: string): Promise<boolean> {
    if (!cart?.foodCourtId) return false;
    try {
      await data.mutate(
        changeCart(s, cart.foodCourtId, { kind: "note", lineId: lineId(line), note }).then((c) => ({
          cart: c,
          points,
          orderTypes,
          deliveryOnlyCourt,
        })),
      );
      await showToast({
        style: Toast.Style.Success,
        title: note.trim() ? "Saved cooking instruction" : "Removed cooking instruction",
      });
      return true;
    } catch (e) {
      await showError("Couldn't save the cooking instruction", e);
      return false;
    }
  }

  async function setQty(line: CartItem, qty: number) {
    if (!cart?.foodCourtId) return;
    try {
      await data.mutate(
        changeCart(s, cart.foodCourtId, { kind: "set", lineId: lineId(line), qty }).then(async (c) => ({
          cart: c,
          points,
          orderTypes,
          deliveryOnlyCourt,
        })),
        {
          optimisticUpdate: (d) =>
            d?.cart
              ? {
                  ...d,
                  cart: {
                    ...d.cart,
                    // The total is worked out from the lines until the server sends the new bill.
                    billDetails: null,
                    itemsList: d.cart.itemsList
                      .map((l) => (lineId(l) === lineId(line) ? withQuantity(l, qty) : l))
                      .filter((l) => l.itemQuantity > 0),
                  },
                }
              : d!,
        },
      );
    } catch (e) {
      await showError("Couldn't update the cart", e);
    }
  }

  async function clearCart() {
    if (!cart) return;
    const ok = await confirmAlert({
      title: "Clear your cart?",
      message: items.length === 1 ? "This removes the only item in it." : `This removes all ${items.length} items.`,
      icon: Icon.Trash,
      primaryAction: { title: "Clear Cart", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    try {
      await data.mutate(
        changeCart(s, cart.foodCourtId ?? "", { kind: "clear" }).then((c) => ({
          cart: c,
          points,
          orderTypes,
          deliveryOnlyCourt,
        })),
      );
      await showToast({ style: Toast.Style.Success, title: "Cart cleared" });
    } catch (e) {
      await showError("Couldn't clear the cart", e);
    }
  }

  async function chooseOrderType(t: OrderType) {
    if (!cart || t === orderType) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: `Switching to ${orderTypeTitle(t)}` });
    try {
      await setOrderType(s.token, s.userId, t);
      // Pick-up can add a packing charge, so wait for the new bill before saying it's done.
      await data.revalidate();
      toast.style = Toast.Style.Success;
      toast.title = `Switched to ${orderTypeTitle(t)}`;
    } catch (e) {
      toast.hide();
      await showError("Couldn't change the order type", e);
    }
  }

  // Only offered where the food court takes both. There are two, so one action switches to the other.
  const otherType: OrderType = orderType === "PICK_UP" ? "DINE_IN" : "PICK_UP";
  const switchOrderType =
    !delivery && orderTypes.length > 1 ? (
      <Action
        title={`Switch to ${orderTypeTitle(otherType)}`}
        icon={ORDER_TYPE_ICON[otherType]}
        shortcut={{ macOS: { modifiers: ["cmd"], key: "t" }, Windows: { modifiers: ["ctrl"], key: "t" } }}
        onAction={() => chooseOrderType(otherType)}
      />
    ) : null;

  async function order() {
    if (ordering.current) return;
    ordering.current = true;
    try {
      const placed = await placeOrder(s);
      await data.revalidate();
      if (placed) push(<OrdersView navigationTitle="My Orders" />);
    } finally {
      ordering.current = false;
    }
  }

  // Delivery needs an address on Isthara regardless of the points balance.
  const placeAction = delivery ? (
    <Action.OpenInBrowser title="Complete Delivery on Isthara" icon={Icon.Globe} url={WEBSITE_CART} />
  ) : enough ? (
    <Action title={`Place Order · ${rupees(total)}`} icon={Icon.CheckCircle} onAction={order} />
  ) : (
    <Action
      title={`Pay ${rupees(total - points)} with UPI or Card`}
      icon={Icon.CreditCard}
      onAction={() => payOnWebsite(total, points)}
    />
  );
  const commonSection = (withSwitch: boolean) => (
    <ActionPanel.Section>
      {withSwitch ? switchOrderType : null}
      <Action.Push title="My Orders" icon={Icon.Receipt} target={<OrdersView navigationTitle="My Orders" />} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={data.revalidate}
      />
      {items.length ? (
        <Action
          title="Clear Cart"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.RemoveAll}
          onAction={clearCart}
        />
      ) : null}
      <LogOutAction />
    </ActionPanel.Section>
  );
  const common = commonSection(true);

  // Group lines by restaurant, like the counters you pick them up from.
  const byVendor = new Map<string, CartItem[]>();
  for (const l of items) {
    const k = clean(l.vendorName) || "Other";
    byVendor.set(k, [...(byVendor.get(k) ?? []), l]);
  }

  return (
    <List isLoading={data.isLoading} navigationTitle={navigationTitle} searchBarPlaceholder="Search your cart">
      {data.error ? (
        <List.EmptyView
          icon={Icon.Wifi}
          title="Couldn't load your cart"
          description={data.error.message}
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={data.revalidate}
              />
              <LogOutAction />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Cart}
          title="Your Cart Is Empty"
          description={`Points balance ${rupees(points)}`}
          actions={
            <ActionPanel>
              <Action title="Order Food" icon={Icon.MagnifyingGlass} onAction={() => openCommand("order-food")} />
              {common}
            </ActionPanel>
          }
        />
      )}
      {items.length > 0 ? (
        <>
          {[...byVendor.entries()].map(([vendor, lines]) => (
            <List.Section key={vendor} title={vendor}>
              {lines.map((l) => (
                <List.Item
                  key={lineId(l)}
                  title={clean(l.itemName)}
                  subtitle={choicesLabel(l.orderedItemCustomizations) || undefined}
                  accessories={[
                    ...(closed.has(l.vendorId) ? [{ tag: { value: "Closed", color: Color.SecondaryText } }] : []),
                    ...(l.cookingInstruction
                      ? [{ icon: Icon.SpeechBubble, tooltip: `Cooking Instruction: ${l.cookingInstruction}` }]
                      : []),
                    { text: { value: `× ${l.itemQuantity}`, color: Color.SecondaryText }, tooltip: "Quantity" },
                    { text: rupees((l.markUpTotalPrice ?? 0) + (l.markUpTotalTax ?? 0)) },
                  ]}
                  actions={
                    <ActionPanel title={clean(l.itemName)}>
                      <ActionPanel.Section>
                        {placeAction}
                        <Action
                          title="Increase Quantity"
                          icon={Icon.Plus}
                          shortcut={{
                            macOS: { modifiers: ["cmd"], key: "=" },
                            Windows: { modifiers: ["ctrl"], key: "=" },
                          }}
                          onAction={() => setQty(l, l.itemQuantity + 1)}
                        />
                        {l.itemQuantity > 1 ? (
                          <Action
                            title="Decrease Quantity"
                            icon={Icon.Minus}
                            shortcut={{
                              macOS: { modifiers: ["cmd"], key: "-" },
                              Windows: { modifiers: ["ctrl"], key: "-" },
                            }}
                            onAction={() => setQty(l, l.itemQuantity - 1)}
                          />
                        ) : null}
                        <Action.Push
                          title={l.cookingInstruction ? "Edit Cooking Instruction" : "Add Cooking Instruction"}
                          icon={Icon.SpeechBubble}
                          shortcut={Keyboard.Shortcut.Common.Edit}
                          target={<CookingInstructionForm line={l} onSave={(note) => setNote(l, note)} />}
                        />
                        <Action
                          title="Remove Item"
                          icon={Icon.XMarkCircle}
                          style={Action.Style.Destructive}
                          shortcut={Keyboard.Shortcut.Common.Remove}
                          onAction={() => setQty(l, 0)}
                        />
                      </ActionPanel.Section>
                      {common}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ))}
          <List.Section title="Summary" subtitle={friendlyCourtName(cart?.foodCourtName)}>
            {Object.entries(cart?.billDetails?.breakup ?? {})
              .filter(([, v]) => typeof v === "number" && v !== 0)
              .map(([k, v]) => (
                <List.Item
                  key={k}
                  title={humanize(k)}
                  accessories={[{ text: rupees(v as number) }]}
                  actions={
                    <ActionPanel>
                      {placeAction}
                      {common}
                    </ActionPanel>
                  }
                />
              ))}
            {delivery || orderTypes.length ? (
              <List.Item
                title="Order Type"
                keywords={delivery ? ["delivery"] : ["dine in", "pick up", "takeaway", "parcel"]}
                accessories={[{ text: orderTypeTitle(delivery ? "DELIVERY" : orderType) }]}
                actions={
                  <ActionPanel>
                    {switchOrderType}
                    {placeAction}
                    {commonSection(false)}
                  </ActionPanel>
                }
              />
            ) : null}
            <List.Item
              title="Total"
              subtitle={
                delivery
                  ? "Choose an address and check out on isthara.com"
                  : enough
                    ? `${rupees(points - total)} points left after ordering`
                    : `You have ${rupees(points)} in points`
              }
              accessories={[
                ...(delivery || enough ? [] : [{ text: `${rupees(total - points)} by UPI` }]),
                { text: { value: rupees(total), color: Color.PrimaryText } },
              ]}
              actions={
                <ActionPanel>
                  {placeAction}
                  {common}
                </ActionPanel>
              }
            />
          </List.Section>
        </>
      ) : null}
    </List>
  );
}

const ACRONYMS = new Set(["gst", "cgst", "sgst", "igst", "upi"]);

/** "packagingCharges" → "Packaging Charges", "cgst" → "CGST". The bill keys come straight from Isthara's API. */
function humanize(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

/** A note to the kitchen for one dish, sent with the order the way Isthara's website sends it. */
function CookingInstructionForm({ line, onSave }: { line: CartItem; onSave: (note: string) => Promise<boolean> }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={clean(line.itemName)}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Instruction"
            icon={Icon.Checkmark}
            onSubmit={async (v: { note: string }) => {
              if (await onSave(v.note)) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="note"
        title="Cooking Instruction"
        placeholder="Less spicy, no onion"
        defaultValue={line.cookingInstruction ?? ""}
        enableMarkdown={false}
      />
    </Form>
  );
}
