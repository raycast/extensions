import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getProduct } from "./amazon";
import { largeImage, type Product } from "./parsers";
import { productMarkdown } from "./product-markdown";
import { productUrl, type Store } from "./stores";
import { AddToCartActions, OpenInSafari } from "./ui";

interface Props {
  store: Store;
  asin: string;
  title?: string;
  /** Data from the result list, so that the page is filled right away */
  known?: Product;
}

export function ProductView({ store, asin, title, known }: Props) {
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (s: Store, a: string) => getProduct(s, a),
    [store, asin],
    { onError: () => undefined },
  );
  const url = productUrl(store, asin);
  const knownImage = known?.image && largeImage(known.image);
  const markdown = productMarkdown(title ?? asin, data, known, knownImage, error?.message);

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`${store.flag} Product`}
      markdown={markdown}
      metadata={
        data && (
          <Detail.Metadata>
            {data.availability && <Detail.Metadata.Label title="Availability" text={data.availability} />}
            {data.delivery && <Detail.Metadata.Label title="Delivery" text={data.delivery} />}
            {data.seller && <Detail.Metadata.Label title="Seller" text={data.seller} />}
            {data.brand && <Detail.Metadata.Label title="Brand" text={data.brand} />}
            {data.bought && <Detail.Metadata.Label title="Popularity" text={data.bought} />}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="ASIN" text={asin} />
            <Detail.Metadata.Label title="Store" text={`${store.flag} amazon.${store.id}`} />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          <AddToCartActions store={store} asin={asin} />
          <OpenInSafari url={url} />
          <Action.CopyToClipboard title="Copy Link" content={url} shortcut={{ modifiers: ["cmd"], key: "l" }} />
          <Action.CopyToClipboard title="Copy ASIN" content={asin} />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    />
  );
}
