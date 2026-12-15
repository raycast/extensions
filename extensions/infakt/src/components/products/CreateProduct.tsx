import { LaunchType, launchCommand } from "@raycast/api";

import { ApiProduct } from "@/api/product";
import { ProductForm } from "@/components/products/ProductForm";
import { ProductFormValues } from "@/types/product";
import { withToast } from "@/utils/toast";

type Props = {
  draftValues?: ProductFormValues;
};

export function CreateProduct({ draftValues }: Props) {
  return (
    <ProductForm
      submitTitle="Create Product"
      draftValues={draftValues}
      onSubmit={async (payload) => {
        const isCreated = await withToast(
          {
            loading: "Adding product",
            success: "Successfully created product 🎉",
            failure: "Failed to create product 😥",
          },
          () => ApiProduct.create(payload),
        );

        if (isCreated) await launchCommand({ name: "search_products", type: LaunchType.UserInitiated });
      }}
    />
  );
}
