import { writeFile } from "node:fs/promises";
import Papa from "papaparse";
import YAML from "yaml";
import { FileKitError } from "../errors";
import { readLimited } from "./document";
import type { Conversion, Converter } from "./types";

export function jsonToYaml(text: string): string {
  return YAML.stringify(JSON.parse(text), { lineWidth: 0 });
}

export function yamlToJson(text: string): string {
  const docs = YAML.parseAllDocuments(text);
  for (const doc of docs) {
    if (doc.errors.length > 0) {
      throw new FileKitError("not-supported", "The YAML has errors", doc.errors[0].message);
    }
  }
  const values = docs.map((d) => d.toJS({ maxAliasCount: 100 }));
  return `${JSON.stringify(values.length === 1 ? values[0] : values, null, 2)}\n`;
}

export function delimitedToJson(text: string, delimiter: "," | "\t"): string {
  const result = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: true,
    delimiter,
  });
  const fatal = result.errors.find((e) => e.type === "Delimiter" || e.code === "UndetectableDelimiter");
  if (fatal) {
    throw new FileKitError("not-supported", "Couldn't read the table", fatal.message);
  }
  return `${JSON.stringify(result.data, null, 2)}\n`;
}

/** JSON array of objects (or of arrays) → CSV/TSV. Object columns are the union of all keys, in first-seen order. */
export function jsonToDelimited(text: string, delimiter: "," | "\t"): string {
  const value = JSON.parse(text) as unknown;
  if (!Array.isArray(value) || value.length === 0) {
    throw new FileKitError(
      "not-supported",
      "The JSON must be a non-empty array",
      'For example: [{"name": "a"}, {"name": "b"}].',
    );
  }
  if (value.every((row) => Array.isArray(row))) {
    return `${Papa.unparse(value as unknown[][], { delimiter, newline: "\n" })}\n`;
  }
  if (!value.every((row) => typeof row === "object" && row !== null && !Array.isArray(row))) {
    throw new FileKitError("not-supported", "Every item in the JSON array must be an object");
  }
  const fields: string[] = [];
  for (const row of value as Record<string, unknown>[]) {
    for (const key of Object.keys(row)) {
      if (!fields.includes(key)) {
        fields.push(key);
      }
    }
  }
  const rows = (value as Record<string, unknown>[]).map((row) =>
    fields.map((f) => {
      const cell = row[f];
      return cell !== null && typeof cell === "object" ? JSON.stringify(cell) : (cell ?? "");
    }),
  );
  return `${Papa.unparse({ fields, data: rows }, { delimiter, newline: "\n" })}\n`;
}

type DataOp = { id: string; label: string; from: string[]; to: string; run: (text: string) => string };

const OPS: DataOp[] = [
  { id: "data:yaml", label: "YAML", from: ["json"], to: "yaml", run: jsonToYaml },
  { id: "data:json", label: "JSON", from: ["yaml", "yml"], to: "json", run: yamlToJson },
  { id: "data:json", label: "JSON", from: ["csv"], to: "json", run: (t) => delimitedToJson(t, ",") },
  { id: "data:json", label: "JSON", from: ["tsv"], to: "json", run: (t) => delimitedToJson(t, "\t") },
  { id: "data:csv", label: "CSV", from: ["json"], to: "csv", run: (t) => jsonToDelimited(t, ",") },
  { id: "data:tsv", label: "TSV", from: ["json"], to: "tsv", run: (t) => jsonToDelimited(t, "\t") },
  {
    id: "data:tsv",
    label: "TSV",
    from: ["csv"],
    to: "tsv",
    run: (t) =>
      Papa.unparse(Papa.parse<string[]>(t, { skipEmptyLines: true }).data, { delimiter: "\t", newline: "\n" }) + "\n",
  },
  {
    id: "data:csv",
    label: "CSV",
    from: ["tsv"],
    to: "csv",
    run: (t) =>
      Papa.unparse(Papa.parse<string[]>(t, { skipEmptyLines: true, delimiter: "\t" }).data, { newline: "\n" }) + "\n",
  },
];

export const dataConverter: Converter = {
  id: "data",
  name: "Data (JSON, YAML, CSV)",
  inputExtensions: ["json", "yaml", "yml", "csv", "tsv"],
  outputExtensions: ["json", "yaml", "csv", "tsv"],
  isAvailable: () => true,
  conversions(ext) {
    return OPS.filter((op) => op.from.includes(ext)).map((op): Conversion => ({
      id: op.id,
      label: op.label,
      group: "Data",
      outputExtension: op.to,
      via: "FileKit",
    }));
  },
  async convert(input, output, conversion) {
    const ext = input.split(".").pop()?.toLowerCase() ?? "";
    const op = OPS.find((o) => o.id === conversion.id && o.from.includes(ext));
    if (!op) {
      throw new Error(`Unknown data conversion ${conversion.id}`);
    }
    let result: string;
    try {
      result = op.run(await readLimited(input));
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new FileKitError("not-supported", "The file isn't valid JSON", error.message);
      }
      throw error;
    }
    await writeFile(output, result, { flag: "wx" });
  },
};
