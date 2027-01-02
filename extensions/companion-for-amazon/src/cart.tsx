import { Action, ActionPanel, Icon, List, Toast, showToast, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { cartUrl, getCart, setCartQuantity } from "./lib/amazon";
import type { CartItem } from "./lib/parsers";
import { ProductView } from "./lib/product-view";
import { productUrl, type Store } from "./lib/stores";
import { OpenInSafari, ProblemView, StoreDropdown, isBlocking, reportStale, showProblem, useStore } from "./lib/ui";

export default function CartCommand() {
  const [store, setStore] = useStore();
  const { data, error, isLoading, mutate, revalidate } = useCachedPromise((s: Store) => getCart(s), [store], {
    onError: reportStale,
  });
  const blocked = error && (isBlocking(error) || !data);
  const count = data?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  const change = async (item: CartItem, quantity: number) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Updating cart…" });
    try {
      await mutate(setCartQuantity(store, item, quantity), {
        // Show the change right away; the list reverts if it fails.
        optimisticUpdate: (cart) =>
          cart && {
            ...cart,
            subtotal: undefined,
            items: cart.items
              .map((i) => (i.itemId === item.itemId ? { ...i, quantity } : i))
              .filter((i) => i.quantity > 0),
          },
      });
      toast.style = Toast.Style.Success;
      toast.title = quantity === 0 ? "Item Removed" : `Quantity Set to ${quantity}`;
    } catch (e) {
      await showProblem(toast, "Cart Not Updated", e);
    }
  };

  const checkout = <OpenInSafari title="Check Out in Safari" url={cartUrl(store)} />;
  const reload = (
    <Action
      title="Reload"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter cart"
      searchBarAccessory={<StoreDropdown store={store} onChange={setStore} />}
    >
      {blocked ? (
        <ProblemView error={error} store={store} onRetry={revalidate} />
      ) : (
        <List.EmptyView
          icon={Icon.Cart}
          title={isLoading ? "Loading cart…" : "Your cart is empty"}
          actions={
            <ActionPanel>
              {checkout}
              {reload}
            </ActionPanel>
          }
        />
      )}
      {!blocked && count > 0 && (
        <List.Section
          title={`${count} ${count === 1 ? "Item" : "Items"}`}
          subtitle={data?.subtotal ? `Subtotal ${data.subtotal}` : undefined}
        >
          {data?.items.map((item) => (
            <List.Item
              key={item.itemId}
              title={item.title}
              icon={item.image ?? Icon.Box}
              accessories={[{ tag: `${item.quantity} ×` }, ...(item.price ? [{ text: item.price }] : [])]}
              actions={
                <ActionPanel>
                  {checkout}
                  <Action.Push
                    title="View Product"
                    icon={Icon.Eye}
                    target={<ProductView store={store} asin={item.asin} title={item.title} />}
                  />
                  <ActionPanel.Section>
                    <Action
                      title="Increase Quantity"
                      icon={Icon.Plus}
                      shortcut={{ modifiers: ["cmd"], key: "+" }}
                      onAction={() => change(item, item.quantity + 1)}
                    />
                    {item.quantity > 1 && (
                      <Action
                        title="Decrease Quantity"
                        icon={Icon.Minus}
                        shortcut={{ modifiers: ["cmd"], key: "-" }}
                        onAction={() => change(item, item.quantity - 1)}
                      />
                    )}
                    <Action
                      title="Remove from Cart"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => change(item, 0)}
                    />
                  </ActionPanel.Section>
                  <Action.CopyToClipboard title="Copy Link" content={productUrl(store, item.asin)} />
                  {reload}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
