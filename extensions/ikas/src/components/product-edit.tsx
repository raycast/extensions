import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import type { Product, StockLocation, Variant } from "../lib/api";
import { savePrice, saveStock } from "../lib/actions";
import { variantLabel } from "../lib/format";

/** Accepts both "149,90" and "149.90". Returns undefined for anything that is not a number. */
function parseNumber(text: string): number | undefined {
  const value = Number(text.trim().replace(/\s/g, "").replace(",", "."));
  return text.trim() && Number.isFinite(value) ? value : undefined;
}

function liveVariants(product: Product): Variant[] {
  return product.variants.filter((variant) => !variant.deleted);
}

function stockAt(variant: Variant | undefined, locationId: string): number {
  const stock = variant?.stocks?.find((item) => !item.deleted && item.stockLocationId === locationId);
  return stock?.stockCount ?? 0;
}

function basePrice(variant: Variant | undefined) {
  return variant?.prices.find((price) => !price.priceListId) ?? variant?.prices[0];
}

async function save(title: string, done: string, task: () => Promise<void>): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await task();
    toast.style = Toast.Style.Success;
    toast.title = done;
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Kaydedilemedi";
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}

function VariantDropdown({
  variants,
  value,
  onChange,
}: {
  variants: Variant[];
  value: string;
  onChange: (id: string) => void;
}) {
  if (variants.length < 2) return null;
  return (
    <Form.Dropdown id="variantId" title="Varyant" value={value} onChange={onChange}>
      {variants.map((variant) => (
        <Form.Dropdown.Item
          key={variant.id}
          value={variant.id}
          title={variantLabel(variant) + (variant.sku ? `  ·  ${variant.sku}` : "")}
        />
      ))}
    </Form.Dropdown>
  );
}

export function StockForm({
  product,
  locations,
  onChanged,
}: {
  product: Product;
  locations: StockLocation[];
  onChanged: () => void;
}) {
  const { pop } = useNavigation();
  const variants = liveVariants(product);
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const variant = variants.find((item) => item.id === variantId);
  const [count, setCount] = useState(String(stockAt(variant, locationId)));
  const [error, setError] = useState<string>();

  // A new variant or location starts from what ikas has for it.
  const select = (nextVariant: string, nextLocation: string) => {
    setVariantId(nextVariant);
    setLocationId(nextLocation);
    setCount(
      String(
        stockAt(
          variants.find((item) => item.id === nextVariant),
          nextLocation,
        ),
      ),
    );
    setError(undefined);
  };

  async function submit() {
    const value = parseNumber(count);
    if (value === undefined || value < 0 || !Number.isInteger(value)) {
      setError("0 ya da daha büyük bir tam sayı yaz");
      return;
    }
    if (!variantId || !locationId) {
      await showToast({ style: Toast.Style.Failure, title: "Varyant ve stok konumu seç" });
      return;
    }
    const ok = await save("Stok kaydediliyor…", `Stok ${value} olarak kaydedildi`, () =>
      saveStock(product, variantId, locationId, value),
    );
    if (ok) {
      onChanged();
      pop();
    }
  }

  return (
    <Form
      navigationTitle={`${product.name} · Stok`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Stoğu Kaydet" icon={Icon.Box} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Ürün" text={product.name} />
      <VariantDropdown variants={variants} value={variantId} onChange={(id) => select(id, locationId)} />
      <Form.Dropdown id="locationId" title="Stok Konumu" value={locationId} onChange={(id) => select(variantId, id)}>
        {locations.map((location) => (
          <Form.Dropdown.Item key={location.id} value={location.id} title={location.name} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="count"
        title="Stok Adedi"
        value={count}
        error={error}
        onChange={(text) => {
          setCount(text);
          setError(undefined);
        }}
        info={`Şu anki stok: ${stockAt(variant, locationId)}`}
      />
    </Form>
  );
}

export function PriceForm({ product, onChanged }: { product: Product; onChanged: () => void }) {
  const { pop } = useNavigation();
  const variants = liveVariants(product);
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const initial = basePrice(variants[0]);
  const [sell, setSell] = useState(initial ? String(initial.sellPrice) : "");
  const [discount, setDiscount] = useState(initial?.discountPrice != null ? String(initial.discountPrice) : "");
  const [sellError, setSellError] = useState<string>();
  const [discountError, setDiscountError] = useState<string>();
  const currency = basePrice(variants.find((item) => item.id === variantId))?.currencyCode ?? "TRY";

  const select = (id: string) => {
    const price = basePrice(variants.find((item) => item.id === id));
    setVariantId(id);
    setSell(price ? String(price.sellPrice) : "");
    setDiscount(price?.discountPrice != null ? String(price.discountPrice) : "");
    setSellError(undefined);
    setDiscountError(undefined);
  };

  async function submit() {
    const sellPrice = parseNumber(sell);
    const discountPrice = discount.trim() ? parseNumber(discount) : null;
    if (sellPrice === undefined || sellPrice <= 0) {
      setSellError("Geçerli bir fiyat yaz");
      return;
    }
    if (discountPrice === undefined || (discountPrice !== null && (discountPrice <= 0 || discountPrice >= sellPrice))) {
      setDiscountError("İndirimli fiyat satış fiyatından düşük olmalı ya da boş kalmalı");
      return;
    }
    const ok = await save("Fiyat kaydediliyor…", "Fiyat kaydedildi", () =>
      savePrice(product, variantId, sellPrice, discountPrice),
    );
    if (ok) {
      onChanged();
      pop();
    }
  }

  return (
    <Form
      navigationTitle={`${product.name} · Fiyat`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Fiyatı Kaydet" icon={Icon.Coins} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Ürün" text={product.name} />
      <VariantDropdown variants={variants} value={variantId} onChange={select} />
      <Form.TextField
        id="sell"
        title={`Satış Fiyatı (${currency})`}
        value={sell}
        error={sellError}
        onChange={(text) => {
          setSell(text);
          setSellError(undefined);
        }}
      />
      <Form.TextField
        id="discount"
        title={`İndirimli Fiyat (${currency})`}
        placeholder="İndirim yoksa boş bırak"
        value={discount}
        error={discountError}
        onChange={(text) => {
          setDiscount(text);
          setDiscountError(undefined);
        }}
      />
      <Form.Description text="Ana fiyat listesindeki fiyat değişir. Diğer fiyat listeleri olduğu gibi kalır." />
    </Form>
  );
}
