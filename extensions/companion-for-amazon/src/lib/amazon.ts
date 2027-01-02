import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import * as parse from "./parsers";
import { AmazonError, getBinary, getPage, postForm, renderPage } from "./safari";
import { productUrl, storeUrl, type Store } from "./stores";

export type SortKey = "relevance" | "price-asc" | "price-desc" | "reviews" | "newest";

const SORT_PARAM: Record<SortKey, string | undefined> = {
  relevance: undefined,
  "price-asc": "price-asc-rank",
  "price-desc": "price-desc-rank",
  reviews: "review-rank",
  newest: "date-desc-rank",
};

const CART_PATH = "/gp/cart/view.html";

function unreadable(what: string, store: Store, path: string, html: string): AmazonError {
  const error = new AmazonError(
    "other",
    `${what} could not be read. Amazon may have changed the page.`,
    storeUrl(store, path),
  );
  error.details = parse.describeStructure(html);
  return error;
}

/** Only used by “Check Connection” */
export async function pageStructure(store: Store, path: string): Promise<string> {
  return parse.describeStructure(await getPage(store, path));
}

// ---------------------------------------------------------------- Search

export function searchPath(query: string, page = 1, sort: SortKey = "relevance"): string {
  const params = new URLSearchParams({ k: query });
  if (page > 1) params.set("page", String(page));
  const sortValue = SORT_PARAM[sort];
  if (sortValue) params.set("s", sortValue);
  return `/s?${params}`;
}

export async function searchProducts(store: Store, query: string, page: number, sort: SortKey) {
  const path = searchPath(query, page, sort);
  const html = await getPage(store, path);
  const products = parse.parseSearch(html);
  if (!products) throw unreadable("The search results", store, path, html);
  return products;
}

/** Suggestions from Amazon's search field. No login needed, and search works without them. */
export async function suggestions(store: Store, prefix: string, signal?: AbortSignal): Promise<string[]> {
  const params = new URLSearchParams({ mid: store.marketplaceId, alias: "aps", prefix });
  const response = await fetch(`https://completion.amazon.${store.id}/api/2017/suggestions?${params}`, { signal });
  if (!response.ok) return [];
  const data = (await response.json()) as { suggestions?: { value?: string }[] };
  return (data.suggestions ?? []).map((s) => s.value).filter((v): v is string => Boolean(v));
}

export async function getProduct(store: Store, asin: string) {
  const html = await getPage(store, `/dp/${asin}`);
  const product = parse.parseProduct(html, asin);
  if (!product) throw unreadable("The product", store, `/dp/${asin}`, html);
  return product;
}

// ---------------------------------------------------------------- Cart

export async function getCart(store: Store): Promise<parse.Cart> {
  const html = await getPage(store, CART_PATH);
  const cart = parse.parseCart(html);
  if (!cart) throw unreadable("The cart", store, CART_PATH, html);
  return cart;
}

const quantityOf = (cart: parse.Cart, asin: string) =>
  cart.items.filter((i) => i.asin === asin).reduce((sum, i) => sum + i.quantity, 0);

/** Adds a product to the cart, then reads the cart to confirm that it arrived. */
export async function addToCart(
  store: Store,
  asin: string,
  quantity = 1,
): Promise<{ cart: parse.Cart; before: number }> {
  const form = parse.parseAddToCartForm(await getPage(store, `/dp/${asin}`));
  if (!form) {
    throw new AmazonError(
      "other",
      "Cannot be added directly: choose a variant or check availability.",
      productUrl(store, asin),
    );
  }
  const before = quantityOf(await getCart(store), asin);
  parse.setField(form, "items[0.base][quantity]", String(quantity));
  parse.setField(form, "quantity", String(quantity));
  parse.setField(form, "submit.add-to-cart", "1");
  await postForm(store, form.action, form.fields);
  const cart = await getCart(store);
  const added = quantityOf(cart, asin) - before;
  if (added < quantity) {
    const message = added > 0 ? `Only ${added} of ${quantity} added.` : "Amazon did not add the product.";
    throw new AmazonError("other", message, productUrl(store, asin));
  }
  return { cart, before };
}

/** Quantity 0 removes the item. */
export async function setCartQuantity(store: Store, item: parse.CartItem, quantity: number): Promise<parse.Cart> {
  const { form } = await getCart(store);
  if (!form) {
    throw new AmazonError("other", "This cart can only be changed in Safari.", storeUrl(store, CART_PATH));
  }
  if (quantity === 0) {
    parse.setField(form, `submit.delete-active.${item.itemId}`, "1");
  } else {
    parse.setField(form, `quantity.${item.itemId}`, String(quantity));
    parse.setField(form, `quantityBox.${item.itemId}`, String(quantity));
    parse.setField(form, `submit.update-quantity.${item.itemId}`, "1");
  }
  await postForm(store, form.action, form.fields);
  const cart = await getCart(store);
  const actual = cart.items.find((i) => i.itemId === item.itemId)?.quantity ?? 0;
  if (actual !== quantity) {
    throw new AmazonError("other", "Amazon did not apply the change.", storeUrl(store, CART_PATH));
  }
  return cart;
}

export const cartUrl = (store: Store) => storeUrl(store, CART_PATH);

// ---------------------------------------------------------------- Orders

export const ORDERS_PER_PAGE = 10;

export function orderDetailsPath(id: string): string {
  return id.toUpperCase().startsWith("D")
    ? `/gp/digital/your-account/order-summary.html?orderID=${id}`
    : `/gp/your-account/order-details?orderID=${id}`;
}

export function orderSummaryPath(id: string): string {
  return id.toUpperCase().startsWith("D")
    ? `/gp/digital/your-account/order-summary.html?orderID=${id}&print=1`
    : `/gp/css/summary/print.html?orderID=${id}`;
}

async function readOrders(store: Store, path: string): Promise<parse.Order[]> {
  let html = await getPage(store, path);
  let orders = parse.parseOrders(html);
  if (orders.length === 0 && parse.needsRendering(html)) {
    html = await renderPage(store, path);
    orders = parse.parseOrders(html);
  }
  // If the page contains order numbers, the list is not empty but structured differently than expected.
  if (orders.length === 0 && parse.mentionsOrders(html)) throw unreadable("The order list", store, path, html);
  return orders;
}

export function ordersPath(period: string, page: number): string {
  const params = new URLSearchParams({ timeFilter: period, startIndex: String(page * ORDERS_PER_PAGE) });
  return `/your-orders/orders?${params}`;
}

export function listOrders(store: Store, period: string, page: number) {
  return readOrders(store, ordersPath(period, page));
}

export function searchOrders(store: Store, query: string) {
  return readOrders(store, `/your-orders/search?${new URLSearchParams({ opt: "ab", search: query })}`);
}

export async function getOrder(store: Store, id: string): Promise<parse.Order> {
  const path = orderDetailsPath(id);
  let html = await getPage(store, path);
  if (parse.needsRendering(html)) html = await renderPage(store, path);
  const order = parse.parseOrderDetails(html, id);
  if (!order) {
    throw new AmazonError("other", `Order ${id} was not found on amazon.${store.id}.`, storeUrl(store, path));
  }
  return order;
}

// ---------------------------------------------------------------- Invoices

export interface InvoiceSearch extends parse.InvoicePage {
  /** Link targets of the invoice pages that were read, for the report */
  seen: string[];
}

/** Finds the PDF links of an order. No result means Amazon offers no PDF invoice (yet). */
export async function findInvoices(
  store: Store,
  order: { id: string; invoiceUrls?: string[] },
): Promise<InvoiceSearch> {
  const known = order.invoiceUrls?.length ? order.invoiceUrls : (await getOrder(store, order.id)).invoiceUrls;
  // The same document can be linked several times with different parameters.
  const pdfs = new Map<string, string>();
  const addPdf = (url: string) => {
    const path = new URL(url, storeUrl(store, "/")).pathname;
    if (!pdfs.has(path)) pdfs.set(path, url);
  };
  known.filter(parse.isPdfUrl).forEach(addPdf);
  const linked = known.filter((u) => !parse.isPdfUrl(u) && !parse.isSummaryUrl(u));
  const guessed =
    linked.length === 0 && pdfs.size === 0
      ? [
          `/your-orders/invoice/popover?orderId=${order.id}`,
          `/gp/shared-cs/ajax/invoice/invoice.html?orderId=${order.id}`,
        ]
      : [];
  let summaryUrl = known.find(parse.isSummaryUrl);
  const seen: string[] = [];
  let failure: unknown;
  for (const url of [...linked, ...guessed]) {
    try {
      const html = await getPage(store, url);
      const page = parse.parseInvoicePage(html);
      page.pdfUrls.forEach(addPdf);
      summaryUrl ??= page.summaryUrl;
      seen.push(parse.describeLinks(html));
      if (guessed.length > 0 && (pdfs.size > 0 || page.summaryUrl)) break;
    } catch (error) {
      if (error instanceof AmazonError && error.kind !== "other") throw error;
      failure = error;
    }
  }
  // An error must not look like “no invoice available” when Amazon itself provided a link.
  if (pdfs.size === 0 && failure && linked.length > 0) throw failure;
  return { pdfUrls: [...pdfs.values()], summaryUrl, seen };
}

export async function getInvoicePdf(store: Store, url: string): Promise<Buffer> {
  const data = await getBinary(store, url);
  if (data.subarray(0, 1024).indexOf("%PDF") < 0) {
    throw new AmazonError("other", "Amazon returned something other than the invoice.", storeUrl(store, url));
  }
  return data;
}

function freePath(folder: string, name: string): string {
  for (let i = 1; ; i++) {
    const path = join(folder, i === 1 ? `${name}.pdf` : `${name} (${i}).pdf`);
    if (!existsSync(path)) return path;
  }
}

/** Downloads all PDF invoices of an order. Without a PDF, `files` is empty and `summaryUrl` points to the summary. */
export async function downloadInvoices(
  store: Store,
  order: { id: string; invoiceUrls?: string[] },
  folder: string,
): Promise<{ files: string[]; summaryUrl: string }> {
  const { pdfUrls, summaryUrl } = await findInvoices(store, order);
  const target = folder.replace(/^~(?=\/|$)/, homedir());
  const files: string[] = [];
  for (const [index, url] of pdfUrls.entries()) {
    const data = await getInvoicePdf(store, url);
    await mkdir(target, { recursive: true });
    const path = freePath(target, `Amazon Invoice ${order.id}${pdfUrls.length > 1 ? `-${index + 1}` : ""}`);
    await writeFile(path, data, { flag: "wx" });
    files.push(path);
  }
  return { files, summaryUrl: storeUrl(store, summaryUrl ?? orderSummaryPath(order.id)) };
}

// ---------------------------------------------------------------- Wishlists

export async function getWishlist(store: Store, listId?: string, next?: string): Promise<parse.WishlistPage> {
  const path = next ?? (listId ? `/hz/wishlist/ls/${listId}` : "/hz/wishlist/ls");
  const html = await getPage(store, path);
  const page = parse.parseWishlist(html);
  if (!page) throw unreadable("The wishlist", store, path, html);
  return page;
}
