import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  findInvoices,
  getInvoicePdf,
  getCart,
  getWishlist,
  listOrders,
  ordersPath,
  pageStructure,
  searchProducts,
  suggestions,
} from "./lib/amazon";
import type { Order } from "./lib/parsers";
import { AmazonError } from "./lib/safari";
import { storeUrl, type Store } from "./lib/stores";
import { OpenInSafari, StoreDropdown, useStore } from "./lib/ui";

interface Result {
  name: string;
  state: "ok" | "empty" | "unsure" | "failed";
  text: string;
  /** Only included in the copied report */
  details?: string;
  url?: string;
}

/** Only reads pages and changes nothing. The report contains counts, never order data. */
async function runChecks(store: Store, report: (results: Result[]) => void): Promise<void> {
  const results: Result[] = [];
  let stop = false;
  const step = async (name: string, check: () => Promise<[Result["state"], string, string?]>) => {
    if (stop) return;
    try {
      const [state, text, details] = await check();
      results.push({ name, state, text, details });
    } catch (error) {
      const problem = error instanceof AmazonError ? error : undefined;
      results.push({
        name,
        state: "failed",
        text: (error as Error).message,
        url: problem?.url,
        details: problem?.details,
      });
      stop = problem?.kind === "setup" || problem?.kind === "automation";
    }
    report([...results]);
  };

  let orders: Order[] = [];
  await step("Test search for “usb”", async () => {
    const products = await searchProducts(store, "usb", 1, "relevance");
    const priced = products.filter((p) => p.price).length;
    if (products.length === 0) return ["failed", "No products found"];
    return ["ok", `${products.length} products read, ${priced} with a price`];
  });
  await step("Search suggestions", async () => {
    const found = await suggestions(store, "usb");
    return found.length > 0 ? ["ok", `${found.length} suggestions for “usb”`] : ["unsure", "No suggestions received"];
  });
  await step("Cart", async () => {
    const cart = await getCart(store);
    if (cart.items.length === 0) return ["empty", "Your cart is empty"];
    return cart.form
      ? ["ok", `${cart.items.length} items, can be changed`]
      : ["unsure", `${cart.items.length} items, can only be changed in Safari`];
  });
  let ordersRead = false;
  await step("Orders", async () => {
    const year = new Date().getFullYear();
    let period = "";
    for (period of ["months-3", `year-${year - 1}`, `year-${year - 2}`, `year-${year - 3}`]) {
      orders = await listOrders(store, period, 0);
      if (orders.length > 0) break;
    }
    ordersRead = true;
    if (orders.length === 0) return ["empty", `No orders since ${year - 3}`];
    const count = (test: (o: Order) => unknown) => orders.filter(test).length;
    const counts = [count((o) => o.date), count((o) => o.total), count((o) => o.items.length)];
    const text = `${orders.length} found, with date ${counts[0]}, total ${counts[1]}, items ${counts[2]}, invoice link ${count((o) => o.invoiceUrls.length)}`;
    const complete = counts.every((c) => c === orders.length) && orders.some((o) => o.invoiceUrls.length > 0);
    return complete ? ["ok", text] : ["unsure", text, await pageStructure(store, ordersPath(period, 0))];
  });
  await step("Invoices", async () => {
    if (!ordersRead) return ["unsure", "Not checked because the orders could not be read"];
    if (orders.length === 0) return ["empty", "No orders, so no invoices"];
    // Recent orders often have no invoice yet, so look at older ones too.
    const older = await listOrders(store, `year-${new Date().getFullYear() - 2}`, 0);
    const sample = [...new Map([...orders, ...older].map((o) => [o.id, o])).values()].filter(
      (o) => o.invoiceUrls.length > 0,
    );
    if (sample.length === 0) return ["unsure", "None of the orders has an invoice link"];
    const seen = new Set<string>();
    for (const [index, order] of sample.entries()) {
      const found = await findInvoices(store, order);
      found.seen.forEach((links) => seen.add(links));
      if (found.pdfUrls.length === 0) continue;
      // Download as a test only, save nothing.
      const pdf = await getInvoicePdf(store, found.pdfUrls[0]);
      return [
        "ok",
        `Downloaded a PDF from order ${index + 1} of ${sample.length} (${Math.ceil(pdf.length / 1024)} KB)`,
      ];
    }
    return ["unsure", `No PDF in ${sample.length} orders`, `Links: ${[...seen].join(" | ")}`];
  });
  await step("Wishlists", async () => {
    const page = await getWishlist(store);
    if (page.lists.length === 0 && page.items.length === 0) return ["empty", "No wishlists found"];
    return ["ok", `${page.lists.length} lists, ${page.items.length} items on the first page`];
  });
}

const ICONS = {
  ok: { source: Icon.CheckCircle, tintColor: Color.Green },
  empty: { source: Icon.Circle, tintColor: Color.SecondaryText },
  unsure: { source: Icon.QuestionMarkCircle, tintColor: Color.Yellow },
  failed: { source: Icon.XMarkCircle, tintColor: Color.Red },
};

const LABELS = { ok: "OK", empty: "EMPTY", unsure: "UNCLEAR", failed: "ERROR" };

export default function CheckConnection() {
  const [store, setStore] = useStore();
  const [results, setResults] = useState<Result[]>([]);
  const { isLoading, revalidate } = usePromise(
    (s: Store) => {
      setResults([]);
      return runChecks(s, setResults);
    },
    [store],
  );
  const report = [
    `amazon.${store.id}`,
    ...results.map((r) => `${LABELS[r.state]} ${r.name}: ${r.text}${r.details ? `\n   ${r.details}` : ""}`),
  ].join("\n");
  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchBarPlaceholder="Connection check"
      searchBarAccessory={<StoreDropdown store={store} onChange={setStore} />}
    >
      <List.EmptyView title="Checking connection…" description="Safari may open an Amazon tab for this." />
      {results.map((r) => (
        <List.Item
          key={r.name}
          title={r.name}
          subtitle={r.text}
          icon={ICONS[r.state]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Report" content={report} />
              <OpenInSafari url={r.url ?? storeUrl(store, "/")} />
              <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
