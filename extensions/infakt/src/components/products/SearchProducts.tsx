import { useState } from "react";

import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  confirmAlert,
  launchCommand,
} from "@raycast/api";

import { ApiProduct } from "@/api/product";
import { UpdateProduct } from "@/components/products/UpdateProduct";
import { Mutate } from "@/hooks/useEntities";
import { useProducts } from "@/hooks/useProducts";
import { ProductObject } from "@/types/product";
import { formatPrice } from "@/utils/formatters";
import { matchesSearch } from "@/utils/labels";
import { lineTotals, toPriceInput } from "@/utils/money";
import { Shortcuts } from "@/utils/shortcuts";
import { withToast } from "@/utils/toast";

export function SearchProducts() {
  const [searchText, setSearchText] = useState("");

  const { productsIsLoading, productsData, productsPagination, productsMutate } = useProducts({
    loadAll: searchText !== "",
  });

  return (
    <List
      isLoading={productsIsLoading}
      pagination={productsPagination}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search products..."
    >
      {productsData
        .filter((product) => matchesSearch(searchText, [product.name]))
        .map((product) => (
          <ProductListItem key={product.id} product={product} mutateProducts={productsMutate} />
        ))}
    </List>
  );
}

type ProductListItemProps = {
  product: ProductObject;
  mutateProducts: Mutate;
};

function ProductListItem({ product, mutateProducts }: ProductListItemProps) {
  const { gross } = lineTotals({
    unitNetPrice: product.unit_net_price ?? 0,
    quantity: 1,
    taxSymbol: product.tax_symbol,
  });

  async function deleteProduct() {
    const isConfirmed = await confirmAlert({
      title: "Delete Product",
      message: "Are you sure you want to delete this product?",
      icon: { source: Icon.Trash, tintColor: Color.Red },
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!isConfirmed) return;

    await withToast(
      {
        loading: "Deleting product",
        success: "Successfully deleted product 🎉",
        failure: "Failed to delete product 😥",
      },
      () => mutateProducts(ApiProduct.delete(product.uuid)),
    );
  }

  return (
    <List.Item
      title={product.name}
      icon={{
        source: Icon.Document,
        tintColor: Color.PrimaryText,
      }}
      accessories={[
        {
          text: formatPrice(gross),
          tooltip: "Unit Gross Price",
        },
      ]}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Product Name"
              content={product.name}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard title="Copy Product ID" content={product.id} shortcut={Shortcuts.CopyId} />
            <Action.CopyToClipboard
              title="Copy Product Gross Price"
              content={toPriceInput(gross)}
              shortcut={Shortcuts.CopyDetail}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Create Product"
              icon={Icon.NewDocument}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={async () => {
                await launchCommand({ name: "create_product", type: LaunchType.UserInitiated });
              }}
            />
            <Action.Push
              title="Edit Product"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={<UpdateProduct product={product} mutateProducts={mutateProducts} />}
            />
            <Action
              title="Delete Product"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={deleteProduct}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
