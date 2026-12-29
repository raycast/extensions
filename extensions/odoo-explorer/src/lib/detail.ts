import { escapeMarkdown, formatFieldValue, formatMany2One, formatMoney, recordTitle } from "./format";
import { DetailRelationConfig, FieldMeta, ModelConfig, OdooRecord } from "./types";

export interface DetailRelationRow {
  label: string;
  value: string;
}

export function detailRelationFields(config: ModelConfig): string[] {
  return (config.detailRelations ?? []).map((relation) => relation.field);
}

export function formatDetailRelationRows(records: OdooRecord[], relation: DetailRelationConfig): DetailRelationRow[] {
  const rows: DetailRelationRow[] = [];
  for (const record of records) {
    const labelValue = relation.labelField ? formatMany2One(record[relation.labelField]) : "";
    const rawValue = relation.valueField ? record[relation.valueField] : record.display_name;
    const value = formatFieldValue(rawValue);
    const label = labelValue || relation.labelField || relation.field;
    if (value) {
      rows.push({ label, value });
    }
  }
  return rows;
}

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
  relationRows: DetailRelationRow[] = [],
): { title: string; markdown: string } {
  const title = recordTitle(record, config, meta);
  const rawTitle = formatFieldValue(record[config.titleField], meta[config.titleField]);
  const displayTitle = typeof record.display_name === "string" ? record.display_name : "";
  const titleSourceField =
    rawTitle && rawTitle !== "/"
      ? config.titleField
      : displayTitle && displayTitle !== "/"
        ? "display_name"
        : undefined;

  const rows: string[] = [];
  for (const field of fields) {
    if (field === titleSourceField) {
      continue;
    }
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

  for (const row of relationRows) {
    const value = row.value.replace(/\r?\n/g, " ").trim();
    if (!value) {
      continue;
    }
    rows.push(`- **${escapeMarkdown(row.label)}:** ${escapeMarkdown(value)}`);
  }

  const markdown = [`# ${escapeMarkdown(title)}`, "", ...(rows.length > 0 ? rows : ["_No readable fields._"])].join(
    "\n",
  );
  return { title, markdown };
}
