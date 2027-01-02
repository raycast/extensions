import * as cheerio from "cheerio";
import type { Cheerio, CheerioAPI } from "cheerio";

// Pure parsing of Amazon pages, without network access or Raycast APIs.
// Amazon changes class names from time to time. Where possible, parsing relies on stable traits
// (order number, ASIN, link target) instead of visible text, which differs by language.

type Node = Cheerio<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Product {
  asin: string;
  title: string;
  image?: string;
  price?: string;
  /** Lowest offer from other sellers when Amazon shows no main price */
  offerPrice?: string;
  oldPrice?: string;
  rating?: string;
  reviews?: string;
  bought?: string;
  delivery?: string;
  prime: boolean;
  sponsored: boolean;
}

export interface ProductDetails {
  asin: string;
  title: string;
  images: string[];
  price?: string;
  offerPrice?: string;
  oldPrice?: string;
  savings?: string;
  brand?: string;
  rating?: string;
  reviews?: string;
  bought?: string;
  availability?: string;
  delivery?: string;
  seller?: string;
  features: string[];
  specs: [string, string][];
}

export interface FormData {
  action: string;
  fields: [string, string][];
}

export interface OrderItem {
  asin?: string;
  title: string;
  image?: string;
}

export interface Order {
  id: string;
  date?: string;
  total?: string;
  status?: string;
  items: OrderItem[];
  invoiceUrls: string[];
  trackingUrl?: string;
  returnUrl?: string;
}

export interface CartItem {
  itemId: string;
  asin: string;
  title: string;
  quantity: number;
  price?: string;
  image?: string;
}

export interface Cart {
  items: CartItem[];
  subtotal?: string;
  form?: FormData;
}

export interface WishlistItem {
  asin?: string;
  title: string;
  price?: string;
  image?: string;
}

export interface WishlistPage {
  lists: { id: string; name: string }[];
  items: WishlistItem[];
  nextUrl?: string;
}

const ORDER_ID = /(?<![\d-])(?:\d{3}|D\d{2})-\d{7}-\d{7}(?![\d-])/i;
const ASIN_IN_PATH = /\/(?:dp|gp\/product|gp\/aw\/d|product-reviews)\/([A-Z0-9]{10})(?=[/?#]|$)/i;

export function findOrderId(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const match = ORDER_ID.exec(text)?.[0];
  if (match) return match.toUpperCase();
  const compact = text.trim().replace(/[\s-]/g, "");
  const plain = /^(\d{3}|D\d{2})(\d{7})(\d{7})$/i.exec(compact);
  return plain ? `${plain[1]}-${plain[2]}-${plain[3]}`.toUpperCase() : undefined;
}

export function findAsin(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  const fromPath = ASIN_IN_PATH.exec(trimmed)?.[1];
  if (fromPath) return fromPath.toUpperCase();
  // Without a link, accept only real ASINs (B0…) and ISBN-10, or any 10-character word would match.
  return /^(B0[A-Z0-9]{8}|\d{9}[\dX])$/i.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

function clean(text: string | undefined): string | undefined {
  const result = text
    ?.replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return result || undefined;
}

function firstText($: CheerioAPI, root: Node, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    for (const element of root.find(selector).toArray()) {
      const text = clean($(element).text());
      if (text) return text;
    }
  }
  return undefined;
}

const MONEY =
  /[€$£¥￥₹円]|zł|ريال|جنيه|درهم|\b(?:EUR|USD|GBP|JPY|CAD|AUD|SEK|PLN|TL|TRY|AED|SAR|EGP|INR|BRL|MXN|SGD|ZAR|kr)\b|\bR\s?\d/;

function firstMoney($: CheerioAPI, elements: Node): string | undefined {
  return elements
    .toArray()
    .map((el) => clean($(el).text()))
    .find((text) => text && text.length <= 20 && /\d/.test(text) && MONEY.test(text));
}

/** “4.6 out of 5”, but also “5つ星のうち4.3”: the maximum of 5 comes first or last, depending on the language. */
export function parseRating(text: string | undefined): string | undefined {
  const numbers = text?.match(/\d(?:[.,]\d)?/g)?.slice(0, 2);
  return numbers?.find((n) => n !== "5") ?? numbers?.[0];
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

/** All link targets, including those in Amazon's popover attributes */
function collectUrls($: CheerioAPI, root: Node): string[] {
  const urls: string[] = [];
  root.find("a[href]").each((_, a) => {
    urls.push($(a).attr("href") ?? "");
  });
  root.find("[data-a-popover], [data-a-modal]").each((_, el) => {
    try {
      const url = JSON.parse($(el).attr("data-a-popover") ?? $(el).attr("data-a-modal") ?? "{}").url;
      if (typeof url === "string") urls.push(url);
    } catch {
      // Invalid JSON: no link
    }
  });
  return unique(urls.filter((u) => u && !/^(javascript:|#)/i.test(u)));
}

// ---------------------------------------------------------------- Search

/** Returns undefined if the page is not a result list at all. */
export function parseSearch(html: string): Product[] | undefined {
  const $ = cheerio.load(html);
  if ($(".s-main-slot, .s-search-results").length === 0) return undefined;
  const products = new Map<string, Product>();
  $('[data-component-type="s-search-result"][data-asin]').each((_, element) => {
    const el = $(element);
    const asin = el.attr("data-asin");
    const titles = el
      .find("h2")
      .toArray()
      .map((h) => clean($(h).text()))
      .filter((t): t is string => Boolean(t));
    if (!asin || titles.length === 0) return;
    const product: Product = {
      asin,
      title: unique(titles).join(" "),
      image: el.find("img.s-image").first().attr("src"),
      price: firstText($, el, [".a-price:not([data-a-strike]) .a-offscreen"]),
      oldPrice: firstText($, el, ['.a-price[data-a-strike="true"] .a-offscreen']),
      rating: parseRating(firstText($, el, [".a-icon-alt"])),
      offerPrice: firstMoney($, el.find('[data-cy="secondary-offer-recipe"] span')),
      bought: firstText($, el, ['[data-cy="reviews-block"] .a-row.a-size-base .a-color-secondary']),
      reviews: el
        .find(
          '[data-csa-c-content-id="alf-customer-ratings-count-component"] a[aria-label], a[href$="#customerReviews"][aria-label]',
        )
        .first()
        .attr("aria-label")
        ?.match(/\d[\d.,\s]*/)?.[0]
        .trim(),
      delivery: firstText($, el, [".udm-primary-delivery-message", '[data-cy="delivery-recipe"]']),
      prime: el.find(".a-icon-prime").length > 0,
      sponsored: el.find(".puis-sponsored-label-text, .s-sponsored-label-text, a[href*='/sspa/']").length > 0,
    };
    // Ads often appear in addition to the organic result. The organic result wins.
    const existing = products.get(asin);
    if (!existing || (existing.sponsored && !product.sponsored)) products.set(asin, product);
  });
  return [...products.values()];
}

/** Merges several result pages. A product that also appears organically does not count as an ad. */
export function mergeProducts(products: Product[], hideSponsored: boolean): Product[] {
  const merged = new Map<string, Product>();
  for (const product of products) {
    const existing = merged.get(product.asin);
    if (!existing || (existing.sponsored && !product.sponsored)) merged.set(product.asin, product);
  }
  return [...merged.values()].filter((p) => !hideSponsored || !p.sponsored);
}

/** Amazon encodes the image size in the file name. This turns a thumbnail into the large version. */
export function largeImage(url: string, size = 1000): string {
  return url.replace(/\._[^/]*_\.(\w+)$/, `._AC_SL${size}_.$1`);
}

/** The price location depends on product type and layout. The most reliable one comes first. */
function productPrice($: CheerioAPI): string | undefined {
  const candidates = [
    () => $('form#addToCart input[name$="[customerVisiblePrice][displayString]"]').first().attr("value"),
    ...[
      "#corePriceDisplay_desktop_feature_div .priceToPay",
      "#corePrice_feature_div .a-price",
      "#apex_desktop .priceToPay",
      "#apex_desktop .a-price:not([data-a-strike])",
      "#buybox .a-price:not([data-a-strike])",
    ].flatMap((selector) => [
      () => $(selector).first().find(".a-offscreen").first().text(),
      () => $(selector).first().find('[aria-hidden="true"]').first().text(),
    ]),
    ...[
      "#apex-pricetopay-accessibility-label",
      "#priceblock_ourprice",
      "#price_inside_buybox",
      "#kindle-price",
      "#price",
      "#tmmSwatches .swatchElement.selected .a-color-price",
      "#tmmSwatches .swatchElement.selected .slot-price",
    ].map((selector) => () => $(selector).first().text()),
  ];
  for (const candidate of candidates) {
    const text = clean(candidate());
    if (text && /\d/.test(text) && text.length <= 60) return text;
  }
  return undefined;
}

function productImages($: CheerioAPI): string[] {
  const urls: string[] = [];
  const main = $("#landingImage, #imgBlkFront, #ebooksImgBlkFront").first();
  try {
    urls.push(...Object.keys(JSON.parse(main.attr("data-a-dynamic-image") ?? "{}")).slice(0, 1));
  } catch {
    // Fall back to the regular image
  }
  if (urls.length === 0) urls.push(main.attr("src") ?? "");
  $("#altImages li.item:not(.videoThumbnail) img")
    .filter((_, img) => urls[0] === "" || $(img).closest(".variant-MAIN").length === 0)
    .each((_, img) => {
      urls.push($(img).attr("src") ?? "");
    });
  const images = urls.filter((u) => /^https:\/\/[^/]+\/images\/I\//.test(u)).map((u) => largeImage(u));
  return unique(images).slice(0, 8);
}

function productSpecs($: CheerioAPI): [string, string][] {
  const specs = new Map<string, string>();
  const add = (label: string | undefined, value: string | undefined) => {
    // Long values are reviews, rankings, or prose, not attributes.
    if (label && value && label.length <= 40 && value.length <= 100 && !specs.has(label)) specs.set(label, value);
  };
  $("#productOverview_feature_div tr").each((_, row) => {
    const cells = $(row).find("td");
    add(clean(cells.eq(0).text()), clean(cells.eq(1).text()));
  });
  $("#productFactsDesktop_feature_div .product-facts-detail").each((_, row) => {
    add(clean($(row).find(".a-col-left").text()), clean($(row).find(".a-col-right").text()));
  });
  $("#prodDetails table tr").each((_, row) => {
    add(clean($(row).find("th").first().text()), clean($(row).find("td").first().text()));
  });
  return [...specs].slice(0, 16);
}

export function parseProduct(html: string, asin: string): ProductDetails | undefined {
  const $ = cheerio.load(html);
  const body = $("body");
  const title = firstText($, body, ["#productTitle", "#title"]);
  if (!title) return undefined;
  const priceArea = $("#corePriceDisplay_desktop_feature_div, #apex_desktop").first();
  return {
    asin,
    title,
    images: productImages($),
    price: productPrice($),
    offerPrice: firstMoney($, $('[id^="olpLinkWidget"] .a-price .a-offscreen')),
    oldPrice: firstText($, priceArea, [".basisPrice .a-offscreen", '.a-price[data-a-strike="true"] .a-offscreen']),
    savings: firstText($, priceArea, [".savingsPercentage"]),
    brand: firstText($, body, ["#bylineInfo"]),
    rating: parseRating($("#acrPopover").first().attr("title")),
    reviews: firstText($, body, ["#acrCustomerReviewText"])
      ?.match(/\d[\d.,\s]*/)?.[0]
      .trim(),
    bought: firstText($, body, ["#social-proofing-faceout-title-tk_bought"]),
    availability: firstText($, body, ["#availability span", "#availability"]),
    delivery: firstText($, body, [
      "#mir-layout-DELIVERY_BLOCK-slot-PRIMARY_DELIVERY_MESSAGE_LARGE",
      "#deliveryBlockMessage",
    ]),
    seller: firstText($, body, [
      "#sellerProfileTriggerId",
      "#merchantInfoFeature_feature_div .offer-display-feature-text-message",
    ]),
    features: unique(
      $("#feature-bullets li, #productFactsDesktop_feature_div ul li")
        .toArray()
        .map((li) => clean($(li).text()))
        .filter((t): t is string => Boolean(t)),
    ),
    specs: productSpecs($),
  };
}

// ---------------------------------------------------------------- Forms

// Safety net: fields that could trigger a purchase are never submitted.
const PURCHASE_FIELD = /buy-?now|one-?click|place-?order|proceed-?to|pipelineType/i;

function readForm($: CheerioAPI, form: Node): FormData | undefined {
  const action = form.attr("action");
  if (form.length === 0 || !action) return undefined;
  const fields: [string, string][] = [];
  form.find('input[type="hidden"][name]').each((_, input) => {
    const name = $(input).attr("name") ?? "";
    if (!PURCHASE_FIELD.test(name)) fields.push([name, $(input).attr("value") ?? ""]);
  });
  return { action, fields };
}

export function parseAddToCartForm(html: string): FormData | undefined {
  const $ = cheerio.load(html);
  const form = $("form#addToCart")
    .filter((_, f) => $(f).find('[name="submit.add-to-cart"], #add-to-cart-button').length > 0)
    .first();
  return readForm($, form);
}

export function setField(form: FormData, name: string, value: string): void {
  form.fields = [...form.fields.filter(([n]) => n !== name), [name, value]];
}

// ---------------------------------------------------------------- Cart

/** Returns undefined if the page cannot be recognized as a cart. */
export function parseCart(html: string): Cart | undefined {
  const $ = cheerio.load(html);
  const active = $("#sc-active-cart");
  const isCart =
    active.length > 0 || $("#activeCartViewForm, .sc-your-amazon-cart-is-empty, #sc-empty-cart").length > 0;
  if (!isCart) return undefined;
  const items: CartItem[] = [];
  active.find("[data-asin][data-itemid]").each((_, element) => {
    const el = $(element);
    const asin = el.attr("data-asin");
    const itemId = el.attr("data-itemid");
    const quantity = Number(el.attr("data-quantity") ?? "1");
    // Items that were just removed remain as a notice row with quantity 0.
    if (!asin || !itemId || quantity === 0 || el.attr("data-removed") === "true") return;
    if (items.some((i) => i.itemId === itemId)) return;
    items.push({
      asin,
      itemId,
      quantity,
      title:
        firstText($, el, [".sc-product-title .a-truncate-full", ".sc-product-title", ".a-truncate-full"]) ??
        clean(el.find("img[alt]").first().attr("alt")) ??
        asin,
      price: firstText($, el, [".sc-product-price", ".a-price .a-offscreen"]),
      image: el.find("img.sc-product-image, img").first().attr("src"),
    });
  });
  return {
    items,
    subtotal: firstText($, $("body"), ["#sc-subtotal-amount-activecart", "#sc-subtotal-amount-buybox"]),
    form: readForm($, $("form#activeCartViewForm").first()),
  };
}

// ---------------------------------------------------------------- Orders

const STATUS_SELECTORS = [
  ".yohtmlc-shipment-status-primaryText",
  ".delivery-box__primary-text",
  '[data-component="shipmentStatus"] .a-text-bold',
  '[data-component="shipmentStatus"]',
  ".js-shipment-info-container .a-size-medium",
];

function parseItems($: CheerioAPI, root: Node): OrderItem[] {
  const items = new Map<string, OrderItem>();
  root.find("a[href]").each((_, a) => {
    const asin = ASIN_IN_PATH.exec($(a).attr("href") ?? "")?.[1]?.toUpperCase();
    if (!asin) return;
    const img = $(a).find("img").first();
    const text = clean($(a).clone().find("img, script").remove().end().text());
    const entry = items.get(asin) ?? { asin, title: "" };
    // Links such as “Buy again” point to the same product. The product title is the longest text.
    for (const candidate of [text, clean(img.attr("alt"))]) {
      if (candidate && candidate.length > entry.title.length) entry.title = candidate;
    }
    entry.image ??= img.attr("data-a-hires") ?? img.attr("src");
    items.set(asin, entry);
  });
  const found = [...items.values()].map((i) => ({ ...i, title: i.title || i.asin || "Item" }));
  if (found.length > 0) return found;
  // Digital or deleted products have no product link.
  return root
    .find(".yohtmlc-product-title, .yohtmlc-item .a-row:first-child, [data-component='itemTitle']")
    .toArray()
    .map((el) => ({ title: clean($(el).text()) ?? "" }))
    .filter((i) => i.title);
}

function orderLinks($: CheerioAPI, root: Node): Pick<Order, "invoiceUrls" | "trackingUrl" | "returnUrl"> {
  const urls = collectUrls($, root);
  return {
    invoiceUrls: urls.filter((u) => /invoice|\/documents\/download\//i.test(u)),
    trackingUrl: urls.find((u) => /progress-tracker|ship-?track|track-package/i.test(u)),
    returnUrl: urls.find((u) => /\/(?:spr\/)?returns\/|\/orc\/returns/i.test(u)),
  };
}

export function parseOrders(html: string): Order[] {
  const $ = cheerio.load(html);
  let cards = $(".js-order-card, .order-card, [data-component='orderCard']");
  if (cards.length === 0) cards = $(".a-box-group").filter((_, el) => ORDER_ID.test($(el).text()));
  const orders = new Map<string, Order>();
  cards.each((_, element) => {
    const card = $(element);
    const id =
      findOrderId(firstText($, card, [".yohtmlc-order-id", "[data-component='orderId']"])) ??
      ORDER_ID.exec(card.text())?.[0]?.toUpperCase() ??
      orderIdFromUrls(collectUrls($, card));
    if (!id || orders.has(id)) return;

    const header = card.find(".order-header, .order-info").first();
    const values: string[] = [];
    header.find(".a-column, .order-header__header-list-item").each((_, column) => {
      if ($(column).find(".a-column, .order-header__header-list-item").length > 0) return;
      const value = firstText($, $(column), [".value", ".a-size-base:not(.a-text-caps)", ".a-row:last-child"]);
      if (value) values.push(value);
    });
    const body = card.clone();
    body.find(".order-header, .order-info").remove();
    orders.set(id, {
      id,
      date: values.find((v) => /\d/.test(v) && !MONEY.test(v) && !ORDER_ID.test(v)),
      total: values.find((v) => /\d/.test(v) && MONEY.test(v)),
      status: firstText($, card, STATUS_SELECTORS),
      items: parseItems($, body),
      ...orderLinks($, card),
    });
  });
  return [...orders.values()];
}

// Amazon's session-id looks exactly like an order number and is on every page.
// In links, a number therefore only counts as the value of an order parameter.
function orderIdFromUrls(urls: string[]): string | undefined {
  for (const url of urls) {
    const value = /order-?id=([D\d][\d-]+)/i.exec(decodeURIComponentSafe(url))?.[1];
    const id = findOrderId(value);
    if (id) return id;
  }
  return undefined;
}

/** Only short, harmless input is sent to Amazon for suggestions, never text pasted by accident. */
export function isSafeForSuggestions(query: string): boolean {
  return query.length >= 2 && query.length <= 60 && !/[@\n]|:\/\/|www\.|\d{6,}/i.test(query);
}

export type DeliveryState = "transit" | "delivered" | "problem";

/** Rough classification of the status text. Unknown languages and returns stay unclassified. */
export function deliveryState(status: string | undefined): DeliveryState | undefined {
  if (!status) return undefined;
  if (/rücksend|rückgabe|zurückge|erstatt|refund|return/i.test(status)) return undefined;
  if (
    /nicht (?:zugestellt|geliefert)|konnte nicht|fehlgeschlagen|verspät|verzöger|undeliver|delayed|attempted/i.test(
      status,
    )
  )
    return "problem";
  if (/storniert|cancel/i.test(status)) return undefined;
  if (
    /zugestellt|geliefert|abgeholt|delivered|collected|livré|consegnat|entregad|bezorgd|dostarczon|levererad/i.test(
      status,
    )
  )
    return "delivered";
  if (
    /unterwegs|zustellung|lieferung|ankunft|kommt|versandt|versendet|abholbereit|arriving|out for delivery|shipped|on the way|expected/i.test(
      status,
    )
  )
    return "transit";
  return undefined;
}

/** Does the page contain orders, whether or not they can be parsed? */
export function mentionsOrders(html: string): boolean {
  const $ = cheerio.load(html);
  $("script, style, noscript").remove();
  return ORDER_ID.test($("body").text()) || orderIdFromUrls(collectUrls($, $("body"))) !== undefined;
}

/**
 * Structure of a page for reports: technical names and link paths only.
 * Anything with digits (numbers, IDs) is dropped or masked, and visible text is never included.
 */
export function describeStructure(html: string): string {
  const $ = cheerio.load(html);
  const topic = /order|ship|deliver|invoice|wish|list-?item|item-?name|total/i;
  const names = new Set<string>();
  $("[class], [id], [data-component]").each((_, el) => {
    const { class: classes = "", id = "", "data-component": component } = $(el).attr() ?? {};
    for (const name of classes.split(/\s+/)) if (topic.test(name) && !/\d/.test(name)) names.add(`.${name}`);
    if (topic.test(id) && !/\d/.test(id)) names.add(`#${id}`);
    if (component && !/\d/.test(component)) names.add(`[${component}]`);
  });
  const paths = new Set<string>();
  for (const url of collectUrls($, $("body"))) {
    const path = url.replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0];
    if (!/order|invoice|document|return|track|wishlist/i.test(path)) continue;
    paths.add(
      path
        .split("/")
        .filter((part) => !/^ref=/.test(part))
        .map((part) => (/\d/.test(part) ? "…" : part))
        .join("/"),
    );
  }
  return `Structure: ${[...names].slice(0, 60).join(" ") || "–"} | Links: ${[...paths].slice(0, 20).join(" ") || "–"}`;
}

/** Amazon.com partly delivers encrypted order data that only becomes readable in a rendered tab. */
export function needsRendering(html: string): boolean {
  return /csd-encrypted/i.test(html);
}

export function parseOrderDetails(html: string, id: string): Order | undefined {
  const $ = cheerio.load(html);
  const details = $("#orderDetails, [data-component='orderDetails'], [data-component='default']").first();
  const root = details.length > 0 ? details : $("body");
  if (!$("body").text().toUpperCase().includes(id.toUpperCase())) return undefined;
  const purchased = root.find("[data-component='purchasedItems'], .yohtmlc-item, .shipment");
  const itemRoot = purchased.length > 0 ? purchased : details;
  const totals = $("#od-subtotals .a-row, [data-component='chargeSummary'] .a-row")
    .toArray()
    .map((row) => $(row))
    .filter((row) => row.find(".a-text-bold").length > 0)
    .map((row) => clean(row.find(".a-column").last().text()) ?? clean(row.text()))
    .filter((t): t is string => Boolean(t && /\d/.test(t) && MONEY.test(t)));
  return {
    id,
    date: firstText($, root, ["[data-component='orderDate']", ".order-date-invoice-item"]),
    total: totals.at(-1),
    status: firstText($, root, STATUS_SELECTORS),
    items: itemRoot.length > 0 ? parseItems($, itemRoot) : [],
    ...orderLinks($, root),
  };
}

export function isPdfUrl(url: string): boolean {
  return /\/documents\/download\/|\.pdf(?:[?#]|$)/i.test(url);
}

export interface InvoicePage {
  pdfUrls: string[];
  /** Printable order summary that Amazon offers even without an invoice */
  summaryUrl?: string;
}

/** Parses the invoice popover or an order page */
export function parseInvoicePage(html: string): InvoicePage {
  const $ = cheerio.load(html);
  const urls = collectUrls($, $.root());
  return { pdfUrls: urls.filter(isPdfUrl), summaryUrl: urls.find(isSummaryUrl) };
}

export function isSummaryUrl(url: string): boolean {
  return /\/order-details\/printable|\/summary\/print\.html|[?&]print=1/i.test(url);
}

/** All link targets of the invoice popover for the report: paths without IDs, parameter names only */
export function describeLinks(html: string): string {
  const $ = cheerio.load(html);
  const links = collectUrls($, $.root()).map((url) => {
    const parsed = new URL(url, "https://amazon.invalid");
    const host = parsed.host === "amazon.invalid" ? "" : parsed.host;
    const path = parsed.pathname
      .split("/")
      .filter((part) => !/^ref=/.test(part))
      .map((part) => (/\d|@|%/.test(part) ? "…" : part))
      .join("/");
    const names = [...new Set(parsed.searchParams.keys())].filter((n) => !/\d/.test(n));
    return `${/^https?:$/.test(parsed.protocol) ? host + path : parsed.protocol}${names.length > 0 ? `?${names.join("&")}` : ""}`;
  });
  return unique(links).slice(0, 15).join(" ") || "no links";
}

// ---------------------------------------------------------------- Wishlists

export function parseWishlist(html: string): WishlistPage | undefined {
  const $ = cheerio.load(html);
  const lists = new Map<string, string>();
  $("#your-lists-nav a[href*='/hz/wishlist/ls/'], #left-nav a[href*='/hz/wishlist/ls/']").each((_, a) => {
    const id = /\/hz\/wishlist\/ls\/([A-Z0-9]{8,})/i.exec($(a).attr("href") ?? "")?.[1];
    const name = firstText($, $(a), ["[id^='wl-list-entry-title']"]) ?? clean($(a).text());
    if (id && name && !lists.has(id)) lists.set(id, name);
  });
  const items = $("li[data-itemid]")
    .toArray()
    .map((element): WishlistItem => {
      const el = $(element);
      const link = el.find("a[id^='itemName_']").first();
      const href = link.attr("href") ?? el.find("a[href*='/dp/']").first().attr("href") ?? "";
      return {
        asin: ASIN_IN_PATH.exec(href)?.[1]?.toUpperCase(),
        title:
          clean(link.attr("title")) ?? clean(link.text()) ?? clean(el.find("img[alt]").first().attr("alt")) ?? "Item",
        price: firstText($, el, [".a-price .a-offscreen", "[id^='itemPrice_']"]),
        image: el.find("img").first().attr("src"),
      };
    });
  if (lists.size === 0 && items.length === 0) {
    // Without any trace of lists or items, the account has no wishlist yet. Otherwise the structure is unexpected.
    const known = $("#g-items, #wl-list-info, #your-lists-nav").length > 0;
    const traces = $("[id^='itemName_'], [data-itemid], a[href*='/hz/wishlist/ls/']").length > 0;
    if (!known && (traces || !/wishlist/i.test(html))) return undefined;
  }
  return {
    lists: [...lists].map(([id, name]) => ({ id, name })),
    items,
    nextUrl:
      $("input.showMoreUrl, input[name='showMoreUrl']").first().attr("value") ||
      $("a.wl-see-more").first().attr("href"),
  };
}

function decodeURIComponentSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
