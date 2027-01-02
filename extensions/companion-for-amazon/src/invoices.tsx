import { Icon, LaunchProps, List, open, showInFinder, showToast } from "@raycast/api";
import { useEffect, useRef } from "react";
import { OrderList, OrderView } from "./lib/order-list";
import { findOrderId } from "./lib/parsers";
import { useInvoices, useStore } from "./lib/ui";

export default function Invoices({ arguments: args }: LaunchProps<{ arguments: Arguments.Invoices }>) {
  const typed = args.orderId?.trim();
  const id = findOrderId(typed);
  if (id) return <DirectDownload id={id} />;
  if (typed) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="That is not an order number"
          description={`“${typed}” does not match. Expected format: 302-1234567-1234567.`}
        />
      </List>
    );
  }
  return <OrderList invoiceMode />;
}

function DirectDownload({ id }: { id: string }) {
  const [store] = useStore();
  const { filesOf, download } = useInvoices();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const files = filesOf(id);
    if (files.length === 0) void download(store, [{ id, invoiceUrls: [] }]);
    else {
      void showToast({
        title: "Invoice Already Downloaded",
        primaryAction: { title: "Open", onAction: () => open(files[0]) },
        secondaryAction: { title: "Show in Finder", onAction: () => showInFinder(files[0]) },
      });
    }
  }, []);
  return <OrderView store={store} orderId={id} />;
}
