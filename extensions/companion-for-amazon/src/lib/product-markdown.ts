import type { Product, ProductDetails } from "./parsers";

/**
 * Text from Amazon pages must not be interpreted as Markdown.
 * Brackets are not escaped with a backslash because Raycast reads \( and \[ as the start of a formula.
 */
export const escapeMarkdown = (text: string) =>
  text
    .replace(/[\\`*_{}#+!|<>~-]/g, "\\$&")
    .replace(/\[/g, "&#91;")
    .replace(/\]/g, "&#93;");

type Facts = Pick<ProductDetails, "title" | "price" | "offerPrice" | "oldPrice" | "savings" | "rating" | "reviews">;

export function stars(rating: string): string {
  const halves = Math.min(10, Math.max(0, Math.round((Number(rating.replace(",", ".")) || 0) * 2)));
  const full = Math.floor(halves / 2);
  const half = halves % 2;
  return "★".repeat(full) + (half ? "½" : "") + "☆".repeat(5 - full - half);
}

/** Main price or, if Amazon shows none, the lowest offer from other sellers */
export function shownPrice(facts: Pick<Facts, "price" | "offerPrice">): string | undefined {
  return facts.price ?? (facts.offerPrice && `from ${facts.offerPrice}`);
}

/** Title, price, and rating stacked, with the same layout in the preview and the product page */
function headline(facts: Facts, heading: "#" | "##", missingPrice: string): string[] {
  const price = [
    shownPrice(facts) ? `**${escapeMarkdown(shownPrice(facts) ?? "")}**` : missingPrice,
    facts.oldPrice && facts.oldPrice !== facts.price ? `~~${escapeMarkdown(facts.oldPrice)}~~` : "",
    facts.savings ? escapeMarkdown(facts.savings) : "",
  ];
  return [
    `${heading} ${escapeMarkdown(facts.title)}`,
    `${heading}# ${price.filter(Boolean).join("  ")}`,
    facts.rating
      ? `${stars(facts.rating)}  **${facts.rating}** out of 5${facts.reviews ? ` · ${facts.reviews} reviews` : ""}`
      : "",
  ];
}

const NO_PRICE_HINT = "Amazon shows no price here, often because the item does not ship to your address.";

const image = (url: string, height: number) => `![](${url}?raycast-height=${height})`;

/** Price and rating come before the title so that they are visible without scrolling even when titles are long. */
export function previewMarkdown(product: Product, imageUrl: string | undefined): string {
  const [heading, priceLine, rating] = headline(product, "##", "No price listed");
  const title = `#${heading}`;
  const price = priceLine.slice(1);
  return [
    imageUrl ? image(imageUrl, 160) : "",
    ...[price, rating, title],
    shownPrice(product) ? "" : NO_PRICE_HINT,
    product.bought ? `🛒 ${escapeMarkdown(product.bought)}` : "",
    product.delivery ? `🚚 ${escapeMarkdown(product.delivery)}` : "",
    product.prime ? "**Prime**" : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** `known` comes from the result list and fills the page before Amazon has responded. */
export function productMarkdown(
  title: string,
  details: Partial<ProductDetails> | undefined,
  known: Product | undefined,
  knownImage: string | undefined,
  problem?: string,
): string {
  const [main, ...more] = details?.images?.length ? details.images : knownImage ? [knownImage] : [];
  const features = details?.features ?? [];
  const specs = details?.specs ?? [];
  const cell = (text: string) => escapeMarkdown(text);
  return [
    ...headline(
      {
        title: details?.title ?? known?.title ?? title,
        price: details?.price ?? known?.price,
        offerPrice: details?.offerPrice ?? known?.offerPrice,
        oldPrice: details?.price ? details.oldPrice : known?.oldPrice,
        savings: details?.savings,
        rating: details?.rating ?? known?.rating,
        reviews: details?.reviews ?? known?.reviews,
      },
      "#",
      details ? "No price listed" : problem ? "" : "Loading price…",
    ),
    problem ? `⚠️ ${escapeMarkdown(problem)}` : "",
    main ? image(main, 380) : "",
    features.length > 0 ? `## Highlights\n\n${features.map((f) => `- ${escapeMarkdown(f)}`).join("\n")}` : "",
    specs.length > 0
      ? `## Specifications\n\n| Attribute | Value |\n| --- | --- |\n${specs.map(([k, v]) => `| ${cell(k)} | ${cell(v)} |`).join("\n")}`
      : "",
    more.length > 0 ? `## More Images\n\n${more.map((url) => image(url, 380)).join("\n\n")}` : "",
  ]
    .filter((part) => part && !/^#+ $/.test(part))
    .join("\n\n");
}

export const CARD = { width: 640, height: 132 };

const escapeXml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\p{Cc}/gu, " ");

/** Estimated width in pixels. SVG does not wrap text by itself. */
function textWidth(text: string, size: number): number {
  let width = 0;
  for (const char of text) {
    if (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/.test(char)) width += 1;
    else if (/[\siljtfrI.,:;'|!()[\]-]/.test(char)) width += 0.33;
    else if (/[mwMW@%]/.test(char)) width += 0.88;
    else if (/\p{Lu}/u.test(char)) width += 0.68;
    else width += 0.57;
  }
  return width * size;
}

export function wrapText(text: string, size: number, maxWidth: number, maxLines: number): string[] {
  // Japanese titles often have no spaces, so they can break after any character.
  const parts = text.match(/[\u2e80-\u9fff\uac00-\ud7af]|[^\s\u2e80-\u9fff\uac00-\ud7af]+|\s+/g) ?? [];
  const lines: string[] = [""];
  for (const part of parts) {
    const last = lines[lines.length - 1];
    if (!last || textWidth(last + part, size) <= maxWidth) lines[lines.length - 1] = last + part;
    else lines.push(part);
  }
  const cut = lines.length > maxLines;
  return lines.slice(0, maxLines).map((line, i) => {
    let result = line.trim();
    const more = cut && i === maxLines - 1;
    if (!more && textWidth(result, size) <= maxWidth) return result;
    while (result && textWidth(`${result}…`, size) > maxWidth) result = [...result].slice(0, -1).join("");
    return `${result.trim()}…`;
  });
}

interface CardOptions {
  dark: boolean;
  /** Key that opens the result, for example ⌘1 */
  shortcut: string;
  /** Product image as a data: URL because SVG files do not load images from the web */
  image?: string;
}

/** A result as a card: image on the left, details on the right */
export function productCard(product: Product, { dark, shortcut, image }: CardOptions): string {
  const ink = dark ? "#ffffff" : "#1a1a1a";
  const left = 142;
  const text = (x: number, y: number, size: number, content: string, attributes = "") =>
    `<text x="${x}" y="${y}" font-size="${size}" ${attributes}>${escapeXml(content)}</text>`;
  const price = shownPrice(product) ?? "No price";
  const showOldPrice = product.oldPrice && product.oldPrice !== product.price;
  const rating = product.rating && `${stars(product.rating)} ${product.rating}`;
  const details = [product.reviews && `(${product.reviews})`, product.bought].filter(Boolean).join(" · ");
  const delivery = [product.prime && "Prime", product.delivery].filter(Boolean).join(" · ");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${CARD.width}" height="${CARD.height}" viewBox="0 0 ${CARD.width} ${CARD.height}">`,
    `<rect width="${CARD.width}" height="${CARD.height}" rx="10" fill="#808080" fill-opacity="0.14"/>`,
    `<rect x="8" y="8" width="116" height="116" rx="7" fill="#ffffff"/>`,
    image ? `<image x="13" y="13" width="106" height="106" href="${image}" xlink:href="${image}"/>` : "",
    `<g font-family="-apple-system, Helvetica, Arial, sans-serif" fill="${ink}">`,
    ...wrapText(product.title, 14, 425, 2).map((line, i) => text(left, 25 + i * 18, 14, line, 'font-weight="600"')),
    text(left, 71, 18, price, 'font-weight="700"'),
    showOldPrice
      ? text(
          left + textWidth(price, 18) + 16,
          71,
          13,
          product.oldPrice ?? "",
          'fill-opacity="0.55" text-decoration="line-through"',
        )
      : "",
    rating ? text(left, 93, 13, rating, `fill="${dark ? "#ffb340" : "#b35c00"}"`) : "",
    details ? text(rating ? left + 110 : left, 93, 13, wrapText(details, 13, 370, 1)[0], 'fill-opacity="0.7"') : "",
    delivery ? text(left, 114, 13, wrapText(delivery, 13, 480, 1)[0], 'fill-opacity="0.7"') : "",
    product.sponsored ? text(630, 114, 11, "Sponsored", 'text-anchor="end" fill-opacity="0.55"') : "",
    `<rect x="594" y="10" width="36" height="21" rx="5" fill="#808080" fill-opacity="0.28"/>`,
    text(612, 25, 12, shortcut, 'text-anchor="middle"'),
    "</g></svg>",
  ].join("");
}
