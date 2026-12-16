import { ApiPaths } from "@/api/helpers";
import { type EntitiesOptions, useEntities } from "@/hooks/useEntities";
import { InvoiceObject } from "@/types/invoice";

export function useInvoices(options?: EntitiesOptions) {
  const { data, error, isLoading, pagination, mutate, revalidate } = useEntities<InvoiceObject>(
    ApiPaths.invoices,
    options,
  );

  return {
    invoicesData: data,
    invoicesIsLoading: isLoading,
    invoicesPagination: pagination,
    invoicesMutate: mutate,
    invoicesError: error,
    reloadInvoices: revalidate,
  };
}
