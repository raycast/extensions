import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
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
    toast.title = "Could not save";
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}

function VariantDropdown({
  variants,
  ...props
}: { variants: Variant[] } & Partial<Form.Dropdown.Props> & { id: string }) {
  if (variants.length < 2) return null;
  return (
    <Form.Dropdown title="Variant" {...props}>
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

interface StockValues {
  variantId: string;
  locationId: string;
  count: string;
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
  const firstVariant = variants[0]?.id ?? "";
  const firstLocation = locations[0]?.id ?? "";
  const countFor = (variantId: string, locationId: string) =>
    String(
      stockAt(
        variants.find((item) => item.id === variantId),
        locationId,
      ),
    );

  const { handleSubmit, itemProps, values, setValue } = useForm<StockValues>({
    initialValues: { variantId: firstVariant, locationId: firstLocation, count: countFor(firstVariant, firstLocation) },
    validation: {
      variantId: (value) => (value ? undefined : "Choose a variant"),
      locationId: (value) => (value ? undefined : "Choose a stock location"),
      count: (value) => {
        const count = parseNumber(value ?? "");
        return count !== undefined && count >= 0 && Number.isInteger(count)
          ? undefined
          : "Enter a whole number, 0 or more";
      },
    },
    async onSubmit(form) {
      const count = parseNumber(form.count) ?? 0;
      const ok = await save("Saving stock…", `Stock set to ${count}`, () =>
        saveStock(product, form.variantId, form.locationId, count),
      );
      if (ok) {
        onChanged();
        pop();
      }
    },
  });

  // A new variant or location starts from what ikas has for it.
  const select = (variantId: string, locationId: string) => {
    setValue("variantId", variantId);
    setValue("locationId", locationId);
    setValue("count", countFor(variantId, locationId));
  };

  return (
    <Form
      navigationTitle={`${product.name} · Stock`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Stock" icon={Icon.Box} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Product" text={product.name} />
      <VariantDropdown variants={variants} {...itemProps.variantId} onChange={(id) => select(id, values.locationId)} />
      <Form.Dropdown title="Stock Location" {...itemProps.locationId} onChange={(id) => select(values.variantId, id)}>
        {locations.map((location) => (
          <Form.Dropdown.Item key={location.id} value={location.id} title={location.name} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="Stock Quantity"
        placeholder="0"
        info={`Current stock: ${countFor(values.variantId, values.locationId)}`}
        {...itemProps.count}
      />
    </Form>
  );
}

interface PriceValues {
  variantId: string;
  sell: string;
  discount: string;
}

function priceFields(variant: Variant | undefined) {
  const price = basePrice(variant);
  return {
    sell: price ? String(price.sellPrice) : "",
    discount: price?.discountPrice != null ? String(price.discountPrice) : "",
  };
}

export function PriceForm({ product, onChanged }: { product: Product; onChanged: () => void }) {
  const { pop } = useNavigation();
  const variants = liveVariants(product);
  const firstVariant = variants[0]?.id ?? "";

  const { handleSubmit, itemProps, values, setValue } = useForm<PriceValues>({
    initialValues: { variantId: firstVariant, ...priceFields(variants[0]) },
    validation: {
      sell: (value) => {
        const price = parseNumber(value ?? "");
        return price !== undefined && price > 0 ? undefined : "Enter a valid price";
      },
      discount: (value) => {
        if (!value?.trim()) return undefined;
        const discount = parseNumber(value);
        const sell = parseNumber(values.sell);
        if (discount === undefined || discount <= 0) return "Enter a valid price or leave it empty";
        return sell !== undefined && discount >= sell
          ? "The discount price must be lower than the sell price"
          : undefined;
      },
    },
    async onSubmit(form) {
      const sellPrice = parseNumber(form.sell) ?? 0;
      const discountPrice = form.discount.trim() ? (parseNumber(form.discount) ?? null) : null;
      const ok = await save("Saving price…", "Price saved", () =>
        savePrice(product, form.variantId, sellPrice, discountPrice),
      );
      if (ok) {
        onChanged();
        pop();
      }
    },
  });
  const currency = basePrice(variants.find((item) => item.id === values.variantId))?.currencyCode ?? "TRY";

  const select = (id: string) => {
    const fields = priceFields(variants.find((item) => item.id === id));
    setValue("variantId", id);
    setValue("sell", fields.sell);
    setValue("discount", fields.discount);
  };

  return (
    <Form
      navigationTitle={`${product.name} · Price`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Price" icon={Icon.Coins} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Product" text={product.name} />
      <VariantDropdown variants={variants} {...itemProps.variantId} onChange={select} />
      <Form.TextField title={`Sell Price (${currency})`} placeholder="149.90" {...itemProps.sell} />
      <Form.TextField
        title={`Discount Price (${currency})`}
        placeholder="Leave empty for no discount"
        {...itemProps.discount}
      />
      <Form.Description text="Changes the price in the main price list. Other price lists stay as they are." />
    </Form>
  );
}
