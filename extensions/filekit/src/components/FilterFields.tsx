import { Form } from "@raycast/api";
import { type FileFilter, parseSize, validateFilter } from "../lib/filter/filter";
import { KIND_ORDER, type FileKind } from "../lib/kinds";
import { formatBytes } from "../lib/archive/entries";

export interface FilterValues {
  kinds: string[];
  extensions: string;
  nameContains: string;
  namePattern: string;
  minSize: string;
  maxSize: string;
  olderThanDays: string;
  newerThanDays: string;
  recursive: boolean;
  includeFolders: boolean;
}

/** Form fields for a FileFilter. Use with `filterFromValues` on submit. */
export function FilterFields({
  initial,
  errors,
}: {
  initial?: FileFilter;
  errors?: Partial<Record<keyof FilterValues, string>>;
}) {
  return (
    <>
      <Form.TagPicker id="kinds" title="Kinds" defaultValue={initial?.kinds ?? []}>
        {KIND_ORDER.map((k) => (
          <Form.TagPicker.Item key={k} value={k} title={k} />
        ))}
      </Form.TagPicker>
      <Form.TextField
        id="extensions"
        title="Extensions"
        placeholder="png, jpg, pdf"
        defaultValue={(initial?.extensions ?? []).join(", ")}
      />
      <Form.TextField
        placeholder="Part of a name"
        id="nameContains"
        title="Name Contains"
        defaultValue={initial?.nameContains ?? ""}
      />
      <Form.TextField
        id="namePattern"
        title="Name Pattern"
        placeholder="^Screenshot"
        info="A regular expression (case-insensitive). Its groups are available as {match:1}, {match:2}… in destinations."
        defaultValue={initial?.namePattern ?? ""}
        error={errors?.namePattern}
      />
      <Form.TextField
        id="minSize"
        title="Larger Than"
        placeholder="10 MB"
        defaultValue={initial?.minBytes !== undefined ? formatBytes(initial.minBytes) : ""}
        error={errors?.minSize}
      />
      <Form.TextField
        id="maxSize"
        title="Smaller Than"
        placeholder="1 GB"
        defaultValue={initial?.maxBytes !== undefined ? formatBytes(initial.maxBytes) : ""}
        error={errors?.maxSize}
      />
      <Form.TextField
        id="olderThanDays"
        title="Older Than (days)"
        placeholder="90"
        defaultValue={initial?.olderThanDays?.toString() ?? ""}
        error={errors?.olderThanDays}
      />
      <Form.TextField
        id="newerThanDays"
        title="Newer Than (days)"
        placeholder="7"
        defaultValue={initial?.newerThanDays?.toString() ?? ""}
        error={errors?.newerThanDays}
      />
      <Form.Checkbox id="recursive" label="Include subfolders" defaultValue={initial?.recursive ?? false} />
      <Form.Checkbox id="includeFolders" label="Match folders too" defaultValue={initial?.includeFolders ?? false} />
    </>
  );
}

export type FilterParse =
  { ok: true; filter: FileFilter } | { ok: false; errors: Partial<Record<keyof FilterValues, string>> };

export function filterFromValues(v: FilterValues): FilterParse {
  const errors: Partial<Record<keyof FilterValues, string>> = {};
  const size = (text: string, key: keyof FilterValues) => {
    if (!text.trim()) return undefined;
    const n = parseSize(text);
    if (n === undefined) errors[key] = "Like 10 MB or 1.5 GB";
    return n;
  };
  const days = (text: string, key: keyof FilterValues) => {
    if (!text.trim()) return undefined;
    const n = Number(text);
    if (!Number.isFinite(n) || n < 0) errors[key] = "A number of days";
    return n;
  };
  const raw = {
    kinds: v.kinds as FileKind[],
    extensions: v.extensions.split(/[,\s]+/).filter(Boolean),
    nameContains: v.nameContains,
    namePattern: v.namePattern,
    minBytes: size(v.minSize, "minSize"),
    maxBytes: size(v.maxSize, "maxSize"),
    olderThanDays: days(v.olderThanDays, "olderThanDays"),
    newerThanDays: days(v.newerThanDays, "newerThanDays"),
    recursive: v.recursive,
    includeFolders: v.includeFolders,
  };
  if (Object.keys(errors).length) return { ok: false, errors };
  const check = validateFilter(raw);
  if (!check.ok) return { ok: false, errors: { namePattern: check.reason } };
  return { ok: true, filter: check.filter };
}
