import { useState } from "react";

import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";

import { useVatRates } from "@/hooks/useVatRates";
import { ProductFormValues, ProductObject, ProductPayload } from "@/types/product";
import { formatPrice } from "@/utils/formatters";
import { withCurrentOption } from "@/utils/labels";
import { lineTotals, parsePrice, toPriceInput } from "@/utils/money";

type Props = {
  submitTitle: string;
  /** Resolves once the request has finished, whether or not it succeeded. */
  onSubmit: (payload: ProductPayload) => Promise<void>;
  /** The product to edit. Leave out to create a new one. */
  product?: ProductObject;
  draftValues?: ProductFormValues;
};

export function ProductForm({ submitTitle, onSubmit, product, draftValues }: Props) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { vatRatesData, vatRatesIsLoading } = useVatRates({ loadAll: true });

  const { handleSubmit, itemProps, values } = useForm<ProductFormValues>({
    async onSubmit({ name, unit, tax_symbol, unit_net_price }) {
      const price = parsePrice(unit_net_price);
      if (isSubmitting || price === null) return;

      setIsSubmitting(true);
      try {
        await onSubmit({ product: { name, unit, tax_symbol, unit_net_price: price } });
      } finally {
        setIsSubmitting(false);
      }
    },
    initialValues: {
      name: product?.name ?? draftValues?.name ?? "",
      unit: product?.unit ?? draftValues?.unit ?? "",
      tax_symbol: product?.tax_symbol ?? draftValues?.tax_symbol ?? "23",
      unit_net_price: product ? toPriceInput(product.unit_net_price ?? 0) : (draftValues?.unit_net_price ?? ""),
    },
    validation: {
      name: FormValidation.Required,
      tax_symbol: FormValidation.Required,
      unit_net_price: (value) => {
        if (parsePrice(value) === null) return "Enter an amount, e.g. 99.99";
      },
    },
  });

  const unitNetPrice = parsePrice(values.unit_net_price);
  const totals = unitNetPrice === null ? null : lineTotals({ unitNetPrice, quantity: 1, taxSymbol: values.tax_symbol });

  const taxOptions = withCurrentOption(
    vatRatesData.map((vat) => ({ value: vat.symbol, title: vat.name })),
    { value: values.tax_symbol, title: values.tax_symbol },
  );

  return (
    <Form
      enableDrafts={!product}
      isLoading={isSubmitting || vatRatesIsLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} icon={Icon.NewDocument} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField autoFocus title="Name" placeholder="Enter name of product" {...itemProps.name} />

      <Form.TextField title="Unit" placeholder="Enter the unit of product" {...itemProps.unit} />

      <Form.Dropdown title="Tax Symbol" {...itemProps.tax_symbol}>
        {taxOptions.map((option) => (
          <Form.Dropdown.Item key={option.value} {...option} />
        ))}
      </Form.Dropdown>

      <Form.TextField title="Unit Net Price" placeholder="99.99" {...itemProps.unit_net_price} />

      <Form.Separator />

      <Form.Description title="VAT Price" text={totals ? formatPrice(totals.tax) : "–"} />

      <Form.Description title="Gross Price" text={totals ? formatPrice(totals.gross) : "–"} />
    </Form>
  );
}
