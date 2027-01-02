import { environment } from "@raycast/api";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { largeImage, type Product } from "./parsers";
import { productCard } from "./product-markdown";

const FOLDER = join(environment.supportPath, "cards");
const KEEP_DAYS = 3;

async function loadImage(url: string | undefined): Promise<string | undefined> {
  // Only Amazon's image servers, nothing else from the page
  if (!url || !/^https:\/\/[\w.-]+\.(media-amazon|ssl-images-amazon)\.com\//.test(url)) return undefined;
  try {
    const response = await fetch(largeImage(url, 320), { signal: AbortSignal.timeout(5000) });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !/^image\/(jpeg|png|gif|webp)$/.test(type)) return undefined;
    return `data:${type};base64,${Buffer.from(await response.arrayBuffer()).toString("base64")}`;
  } catch {
    return undefined;
  }
}

function removeOldCards() {
  for (const name of readdirSync(FOLDER)) {
    const file = join(FOLDER, name);
    if (Date.now() - statSync(file).mtimeMs > KEEP_DAYS * 86_400_000) unlinkSync(file);
  }
}

/** Draws the cards and returns their file paths. Existing ones are reused. */
export async function cardFiles(products: Product[], dark: boolean): Promise<string[]> {
  mkdirSync(FOLDER, { recursive: true });
  removeOldCards();
  return Promise.all(
    products.map(async (product, i) => {
      const shortcut = `⌘${i + 1}`;
      const plain = productCard(product, { dark, shortcut });
      const name = createHash("sha1")
        .update(plain + (product.image ?? ""))
        .digest("hex");
      const file = join(FOLDER, `${name}.svg`);
      if (existsSync(file)) return file;
      const image = await loadImage(product.image);
      // Use another name without an image so that it is retried next time
      const target = image || !product.image ? file : join(FOLDER, `${name}-plain.svg`);
      writeFileSync(target, image ? productCard(product, { dark, shortcut, image }) : plain);
      return target;
    }),
  );
}
