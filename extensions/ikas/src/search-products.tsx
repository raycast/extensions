import { Action, ActionPanel, Color, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { DisconnectAction, RequireConnection } from "./components/connect";
import { ErrorView } from "./components/error-view";
import { PriceForm, StockForm } from "./components/product-edit";
import {
  getMerchant,
  getStorefrontUrl,
  listStockLocations,
  searchProducts,
  type Product,
  type StockFilter,
  type StockLocation,
} from "./lib/api";
import {
  adminUrl,
  formatMoney,
  imageUrl,
  mainImageId,
  md,
  variantLabel,
  variantPrice,
  variantStock,
} from "./lib/format";

export default function Command() {
  return (
    <RequireConnection>
      <SearchProducts />
    </RequireConnection>
  );
}

type StockView = "all" | "low" | "out";

/** The low stock limit from the preferences; anything unreadable falls back to 5. */
function lowStockLimit(): number {
  const value = Number(getPreferenceValues<Preferences.SearchProducts>().lowStockThreshold);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 5;
}

function SearchProducts() {
  const [searchText, setSearchText] = useState("");
  const [stockView, setStockView] = useState<StockView>("all");
  const limit = lowStockLimit();
  const stockFilter: StockFilter =
    stockView === "low" ? { kind: "low", max: limit } : stockView === "out" ? { kind: "out" } : { kind: "all" };
  const {
    data: products,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(searchProducts, [searchText, stockFilter], { keepPreviousData: true });
  const { data: merchant } = useCachedPromise(getMerchant, []);
  const { data: storefrontUrl } = useCachedPromise(getStorefrontUrl, [merchant?.storeName], {
    execute: merchant !== undefined,
  });
  const { data: locations } = useCachedPromise(listStockLocations, []);
  const locationNames = useMemo(
    () => new Map((locations ?? []).map((location: StockLocation) => [location.id, location.name])),
    [locations],
  );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && (products?.length ?? 0) > 0}
      searchBarPlaceholder="Ürün adı, SKU ya da barkod"
      onSearchTextChange={setSearchText}
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Stok" value={stockView} onChange={(value) => setStockView(value as StockView)}>
          <List.Dropdown.Item title="Tüm Ürünler" value="all" icon={Icon.List} />
          <List.Dropdown.Item title={`Az Stoklu (${limit} ve altı)`} value="low" icon={Icon.ExclamationMark} />
          <List.Dropdown.Item title="Stokta Olmayanlar" value="out" icon={Icon.XMarkCircle} />
        </List.Dropdown>
      }
    >
      {error ? (
        <ErrorView error={error} onReconnected={revalidate} />
      ) : (
        <>
          <List.EmptyView
            icon={searchText ? Icon.MagnifyingGlass : Icon.Box}
            title={searchText ? "Ürün bulunamadı" : "Henüz ürün yok"}
          />
          <List.Section
            title={
              stockView === "low"
                ? "Az Stoklu"
                : stockView === "out"
                  ? "Stokta Olmayanlar"
                  : searchText
                    ? "Sonuçlar"
                    : "Son Güncellenenler"
            }
          >
            {(products ?? []).map((product) => (
              <ProductItem
                key={product.id}
                product={product}
                merchantId={merchant?.id}
                storeName={merchant?.storeName}
                storefrontUrl={storefrontUrl}
                locationNames={locationNames}
                locations={locations ?? []}
                onChanged={revalidate}
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function ProductItem({
  product,
  merchantId,
  storeName,
  storefrontUrl,
  locationNames,
  locations,
  onChanged,
}: {
  product: Product;
  merchantId: string | undefined;
  storeName: string | null | undefined;
  storefrontUrl: string | null | undefined;
  locationNames: Map<string, string>;
  locations: StockLocation[];
  onChanged: () => void;
}) {
  const variants = product.variants.filter((variant) => !variant.deleted);
  const stock = product.totalStock ?? variants.reduce((sum, variant) => sum + variantStock(variant), 0);
  const firstPrice = variants.map(variantPrice).find(Boolean);
  const image = imageUrl(merchantId, mainImageId(variants));
  const sku = variants.find((variant) => variant.sku)?.sku;
  const admin = adminUrl(storeName);
  const productUrl = storefrontUrl && product.metaData?.slug ? `${storefrontUrl}/${product.metaData.slug}` : undefined;

  return (
    <List.Item
      title={product.name}
      icon={image ? { source: image } : Icon.Box}
      keywords={variants.flatMap((variant) => [variant.sku ?? "", ...(variant.barcodeList ?? [])]).filter(Boolean)}
      accessories={[
        {
          tag: {
            value: stock > 0 ? `${stock} stokta` : "Stokta yok",
            color: stock > 0 ? Color.Green : Color.Red,
          },
        },
      ]}
      detail={<List.Item.Detail markdown={productMarkdown(product, merchantId, locationNames)} />}
      actions={
        <ActionPanel>
          {productUrl && <Action.OpenInBrowser title="Ürün Sayfasını Aç" icon={Icon.Globe} url={productUrl} />}
          {productUrl && (
            <Action.CopyToClipboard
              title="Ürün Linkini Kopyala"
              icon={Icon.Link}
              content={productUrl}
              shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            />
          )}
          {firstPrice && (
            <Action.CopyToClipboard
              title="Fiyatı Kopyala"
              icon={Icon.Coins}
              content={formatMoney(firstPrice.price, firstPrice.currency)}
            />
          )}
          <Action.CopyToClipboard title="Ürün Adını Kopyala" icon={Icon.Clipboard} content={product.name} />
          {sku && (
            <Action.CopyToClipboard
              title="SKU'yu Kopyala"
              icon={Icon.BarCode}
              content={sku}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
          {admin && (
            <Action.OpenInBrowser
              title="ikas Panelini Aç"
              icon={Icon.Globe}
              url={admin}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          )}
          <ActionPanel.Section title="Düzenle">
            <Action.Push
              title="Stok Güncelle"
              icon={Icon.Box}
              shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
              target={<StockForm product={product} locations={locations} onChanged={onChanged} />}
            />
            <Action.Push
              title="Fiyat Güncelle"
              icon={Icon.Coins}
              shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              target={<PriceForm product={product} onChanged={onChanged} />}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <DisconnectAction />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function productMarkdown(product: Product, merchantId: string | undefined, locationNames: Map<string, string>): string {
  const variants = product.variants.filter((variant) => !variant.deleted);
  const image = imageUrl(merchantId, mainImageId(variants), 400);
  const showLocations = locationNames.size > 1;

  const rows = variants.map((variant) => {
    const price = variantPrice(variant);
    const priceText = price
      ? formatMoney(price.price, price.currency) +
        (price.original != null ? ` ~~${formatMoney(price.original, price.currency)}~~` : "")
      : "-";
    const perLocation = (variant.stocks ?? [])
      .filter((stock) => !stock.deleted)
      .map((stock) => `${md(locationNames.get(stock.stockLocationId) ?? "?")}: ${stock.stockCount}`)
      .join(", ");
    const stockText = `${variantStock(variant)}${showLocations && perLocation ? ` (${perLocation})` : ""}`;
    const label = md(variantLabel(variant)) + (variant.isActive ? "" : " *(pasif)*");
    return `| ${label} | ${md(variant.sku ?? "-")} | ${priceText} | ${stockText} |`;
  });

  return [
    `## ${md(product.name)}`,
    product.brand?.name ? `*${md(product.brand.name)}*` : "",
    image ? `![](${image}?raycast-height=180)` : "",
    "| Varyant | SKU | Fiyat | Stok |\n|---|---|---|---|\n" + rows.join("\n"),
  ]
    .filter(Boolean)
    .join("\n\n");
}
