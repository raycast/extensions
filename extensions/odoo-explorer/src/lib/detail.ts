import { escapeMarkdown, formatFieldValue, formatMoney, recordTitle } from "./format";
import { FieldMeta, ModelConfig, OdooRecord } from "./types";

function identityFields(config: ModelConfig): string[] {
  return Array.from(
    new Set([
      config.titleField,
      ...(config.subtitleFields ?? []),
      ...config.columns.map((column) => column.field),
      ...config.searchFields,
      ...(config.companyField ? [config.companyField] : []),
    ]),
  );
}

export function pickDetailFields(config: ModelConfig, meta: Record<string, FieldMeta>): string[] {
  const base = config.detailFields?.length ? config.detailFields : identityFields(config);
  if (Object.keys(meta).length === 0) {
    return base;
  }
  const fields = base.filter((field) => Boolean(meta[field]));
  if (!fields.includes(config.titleField) && meta.display_name && !fields.includes("display_name")) {
    fields.unshift("display_name");
  }
  return fields;
}

export function buildDetailMarkdown(
  record: OdooRecord,
  fields: string[],
  meta: Record<string, FieldMeta>,
  config: ModelConfig,
): { title: string; markdown: string } {
  const title = recordTitle(record, config, meta);

  const rows: string[] = [];
  for (const field of fields) {
    const fieldMeta = meta[field];
    const rawValue = record[field];
    const value =
      fieldMeta?.type === "monetary"
        ? formatMoney(rawValue, record[fieldMeta.currency_field ?? "currency_id"] ?? record.company_currency)
        : formatFieldValue(rawValue, fieldMeta);
    if (!value) {
      continue;
    }
    const label = fieldMeta?.string ?? field;
    rows.push(`- **${escapeMarkdown(label)}:** ${escapeMarkdown(value.replace(/\r?\n/g, " "))}`);
  }

  const markdown = [`# ${escapeMarkdown(title)}`, "", ...(rows.length > 0 ? rows : ["_No readable fields._"])].join(
    "\n",
  );
  return { title, markdown };
}
