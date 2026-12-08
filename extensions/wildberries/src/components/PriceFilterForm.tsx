import { useRef } from "react";
import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import type { SearchFilterState } from "../types/wildberries";

interface PriceFilterFormValues {
  priceMin: string;
  priceMax: string;
  highRating: boolean;
  originalOnly: boolean;
  inStockOnly: boolean;
}

export interface PriceFilterFormProps {
  initialFilters: SearchFilterState;
  onApply: (filters: SearchFilterState) => void;
}

function parseOptionalPrice(raw: string | undefined): number | undefined {
  const cleaned = raw?.trim().replace(/\s+/g, "").replace(",", ".");
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : Number.NaN;
}

/** Pushed form to configure price range and quality filters in Search Products. */
export function PriceFilterForm({ initialFilters, onApply }: PriceFilterFormProps) {
  const { pop } = useNavigation();
  const submittingRef = useRef(false);

  const { handleSubmit, itemProps, values } = useForm<PriceFilterFormValues>({
    initialValues: {
      priceMin: initialFilters.priceMin !== undefined ? String(initialFilters.priceMin) : "",
      priceMax: initialFilters.priceMax !== undefined ? String(initialFilters.priceMax) : "",
      highRating: Boolean(initialFilters.highRating),
      originalOnly: Boolean(initialFilters.originalOnly),
      inStockOnly: Boolean(initialFilters.inStockOnly),
    },
    validation: {
      priceMin: (val) => {
        const parsed = parseOptionalPrice(val);
        if (parsed === undefined) return undefined;
        if (Number.isNaN(parsed) || parsed < 0) {
          return "Enter a valid non-negative price in RUB.";
        }
        return undefined;
      },
      priceMax: (val) => {
        const maxVal = parseOptionalPrice(val);
        if (maxVal === undefined) return undefined;
        if (Number.isNaN(maxVal) || maxVal < 0) {
          return "Enter a valid non-negative price in RUB.";
        }
        const minVal = parseOptionalPrice(values.priceMin);
        if (minVal !== undefined && !Number.isNaN(minVal) && maxVal < minVal) {
          return "Maximum price must be greater than or equal to minimum price.";
        }
        return undefined;
      },
    },
    onSubmit(formValues) {
      if (submittingRef.current) return;
      submittingRef.current = true;
      try {
        const priceMin = parseOptionalPrice(formValues.priceMin);
        const priceMax = parseOptionalPrice(formValues.priceMax);
        onApply({
          ...(priceMin !== undefined && !Number.isNaN(priceMin) ? { priceMin } : {}),
          ...(priceMax !== undefined && !Number.isNaN(priceMax) ? { priceMax } : {}),
          ...(formValues.highRating ? { highRating: true } : {}),
          ...(formValues.originalOnly ? { originalOnly: true } : {}),
          ...(formValues.inStockOnly ? { inStockOnly: true } : {}),
        });
        pop();
      } finally {
        submittingRef.current = false;
      }
    },
  });

  function handleReset() {
    onApply({});
    pop();
  }

  return (
    <Form
      navigationTitle="Filter Search Results"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Filters" icon={Icon.Filter} onSubmit={handleSubmit} />
          <Action title="Reset All Filters" icon={Icon.XMarkCircle} onAction={handleReset} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Minimum Price (RUB)"
        placeholder="e.g. 1000"
        info="Leave empty for no minimum price."
        {...itemProps.priceMin}
      />
      <Form.TextField
        title="Maximum Price (RUB)"
        placeholder="e.g. 15000"
        info="Leave empty for no maximum price."
        {...itemProps.priceMax}
      />
      <Form.Separator />
      <Form.Checkbox label="High Rating Only (4.5+)" {...itemProps.highRating} />
      <Form.Checkbox label="Original / Brand-Certified Only" {...itemProps.originalOnly} />
      <Form.Checkbox label="In Stock Only" {...itemProps.inStockOnly} />
    </Form>
  );
}
