import { Action, ActionPanel, Icon, LaunchProps, List, Toast, showToast } from "@raycast/api";
import { useState } from "react";
import { OrderView } from "./lib/order-list";
import { findOrderId } from "./lib/parsers";
import { InvoiceActions, StoreDropdown, pickFromClipboard, useStore } from "./lib/ui";

export default function FindOrder({ arguments: args }: LaunchProps<{ arguments: Arguments.FindOrder }>) {
  const [store, setStore] = useStore();
  const [text, setText] = useState(args.orderId ?? "");

  const initialId = findOrderId(args.orderId);
  if (initialId) return <OrderView store={store} orderId={initialId} />;

  const id = findOrderId(text);
  const paste = async () => {
    const picked = await pickFromClipboard();
    if (picked?.orderId) setText(picked.orderId);
    else if (picked) await showToast({ style: Toast.Style.Failure, title: "That Is a Product, Not an Order Number" });
  };
  return (
    <List
      filtering={false}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Order number, e.g. 302-1234567-1234567"
      searchBarAccessory={<StoreDropdown store={store} onChange={setStore} />}
    >
      {id ? (
        <List.Item
          title={id}
          icon={Icon.Hashtag}
          actions={
            <ActionPanel>
              <Action.Push title="View Order" icon={Icon.Eye} target={<OrderView store={store} orderId={id} />} />
              <InvoiceActions store={store} order={{ id, invoiceUrls: [] }} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Hashtag}
          title={text.trim() ? "Not a complete order number yet" : "Enter an order number"}
          description="17 digits, with or without dashes. Digital orders start with D."
          actions={
            <ActionPanel>
              <Action title="Paste from Clipboard" icon={Icon.Clipboard} onAction={paste} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
