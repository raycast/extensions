import { Action, ActionPanel, Color, Detail, Icon, useNavigation } from "@raycast/api";
import { pathToFileURL } from "node:url";
import { formatPrice } from "../lib/format";
import { imageMarkdown, productImageUrl } from "../lib/image";
import type { CreateItemInput, Wishlist } from "../lib/types";

type Props = {
  wishlist: Wishlist;
  item: CreateItemInput;
  localFile?: string;
  error?: string;
  onAdd: () => Promise<void>;
};

function plainText(text: string) {
  // Raycast renders \[...\] as LaTeX, so brackets become entities instead of escapes
  return text
    .replace(/\s+/g, " ")
    .replace(/([\\`*_<>~|$])/g, "\\$1")
    .replaceAll("[", "&#91;")
    .replaceAll("]", "&#93;");
}

export function WishPreview({ wishlist, item, localFile, error, onAdd }: Props) {
  const { pop } = useNavigation();
  const category = wishlist.categories?.find((candidate) => candidate.id === item.categoryId);
  const store = item.link && URL.parse(item.link)?.hostname.replace(/^(www\.|m\.)/i, "");
  const price = Number.isFinite(item.price) ? formatPrice(item.price ?? null, item.currency) : undefined;
  const imageURL = item.image && productImageUrl(item.image);
  const image = localFile ? pathToFileURL(localFile).href : imageURL;
  let photo = item.image ? "_Image unavailable_" : "_No image selected_";
  if (image) {
    const source = image.split("#")[0].replaceAll("(", "%28").replaceAll(")", "%29");
    photo = imageMarkdown("Product photo", source, 240);
  }
  const markdown = [
    photo,
    `## ${plainText(item.title) || "Untitled Wish"}`,
    item.description && plainText(item.description),
    error && `**${error}**`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle="Wish Preview"
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          {store && <Detail.Metadata.Label title="Store" text={store} />}
          {price && <Detail.Metadata.Label title="Price" text={price} />}
          <Detail.Metadata.Label
            title="Quantity"
            text={Number.isInteger(item.quantity) && item.quantity > 0 ? String(item.quantity) : "Invalid"}
          />
          {item.priorityWish && (
            <Detail.Metadata.Label
              title="Priority"
              icon={{ source: Icon.Star, tintColor: Color.Yellow }}
              text="Most wanted"
            />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Wishlist" text={wishlist.title} />
          {category && (
            <Detail.Metadata.Label title="Category" icon={category.icon ?? undefined} text={category.name} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {!error && <Action title="Add to Wishlist" icon={Icon.Plus} onAction={onAdd} />}
          <Action title="Edit Wish" icon={Icon.Pencil} onAction={pop} />
          {imageURL && <Action.OpenInBrowser title="Open Image in Browser" url={imageURL} />}
          {imageURL && <Action.CopyToClipboard title="Copy Image URL" content={imageURL} />}
        </ActionPanel>
      }
    />
  );
}
