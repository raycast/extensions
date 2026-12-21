import { LaunchProps } from "@raycast/api";

import { CreateProduct } from "@/components/products/CreateProduct";
import { ProductFormValues } from "@/types/product";

export default function Command({ draftValues }: LaunchProps<{ draftValues: ProductFormValues }>) {
  return <CreateProduct draftValues={draftValues} />;
}
