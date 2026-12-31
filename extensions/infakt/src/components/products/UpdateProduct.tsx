import { useNavigation } from "@raycast/api";

import { ApiProduct } from "@/api/product";
import { ProductForm } from "@/components/products/ProductForm";
import { Mutate } from "@/hooks/useEntities";
import { ProductObject } from "@/types/product";
import { withToast } from "@/utils/toast";

type Props = {
  product: ProductObject;
  mutateProducts: Mutate;
};

export function UpdateProduct({ product, mutateProducts }: Props) {
  const { pop } = useNavigation();

  return (
    <ProductForm
      submitTitle="Update Product"
      product={product}
      onSubmit={async (payload) => {
        const isUpdated = await withToast(
          {
            loading: "Updating product",
            success: "Successfully updated product 🎉",
            failure: "Failed to update product 😥",
          },
          () => mutateProducts(ApiProduct.update(product.uuid, payload)),
        );

        if (isUpdated) pop();
      }}
    />
  );
}
