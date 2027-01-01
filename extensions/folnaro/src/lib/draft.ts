import { parseDecimalInput } from "./format";
import { t } from "./text";
import type { DraftLineInput } from "./types";

/** Units offered in the form; the helper takes any UN/ECE Rec. 20 code (docs/mcp/documents.md). */
export const UNITS = ["HUR", "DAY", "H87", "LS", "MON"] as const;
export const TAX_RATES = ["19", "7", "0"] as const;

/** One line item block of the form; `key` names its fields (`title-<key>`, `price-<key>`, …). */
export interface LineState {
  key: number;
}

export type FormValues = Record<string, string | Date | null | undefined>;

type Rule = (value: unknown) => string | undefined;

const text = (value: unknown) => String(value ?? "").trim();

const LINE_RULES: Record<string, Rule> = {
  title: (value) => (text(value) ? undefined : t("draft.validation.lineTitle")),
  quantity: (value) => (parseDecimalInput(text(value)) ? undefined : t("draft.validation.quantity")),
  price: (value) => (parseDecimalInput(text(value)) ? undefined : t("draft.validation.price")),
};

/** The values a new line item block starts with. */
export function lineDefaults(key: number): Record<string, string> {
  return {
    [`title-${key}`]: "",
    [`quantity-${key}`]: "1",
    [`unit-${key}`]: "HUR",
    [`price-${key}`]: "",
    [`tax-${key}`]: "19",
  };
}

/** The `useForm` validation of every line item block on screen. */
export function lineValidation(lines: LineState[]): Record<string, Rule> {
  return Object.fromEntries(
    lines.flatMap(({ key }) => Object.entries(LINE_RULES).map(([field, rule]) => [`${field}-${key}`, rule])),
  );
}

/**
 * Turns the form into documents_create_draft lines, or field errors.
 * Unit prices are net; Folnaro computes line totals and VAT itself.
 */
export function buildLines(
  values: FormValues,
  lines: LineState[],
): { lines?: DraftLineInput[]; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  for (const [id, rule] of Object.entries(lineValidation(lines))) {
    const error = rule(values[id]);
    if (error) errors[id] = error;
  }
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    lines: lines.map(({ key }) => ({
      kind: "item",
      title: text(values[`title-${key}`]),
      quantity: parseDecimalInput(text(values[`quantity-${key}`])) as string,
      unit: String(values[`unit-${key}`] || "HUR"),
      unit_price: parseDecimalInput(text(values[`price-${key}`])) as string,
      tax_rate: String(values[`tax-${key}`] || "19"),
    })),
  };
}
