import type { Field, MapEntry, Route, Values } from "./types";

export class FieldError extends Error {
  constructor(
    public field: string,
    message: string,
  ) {
    super(message);
  }
}

export function label(name: string): string {
  return name
    .replaceAll("_", " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .replace(/\bId\b/g, "ID")
    .replace(/\bHtml\b/g, "HTML")
    .replace(/\bUrl\b/g, "URL")
    .replace(/\bUrls\b/g, "URLs")
    .replace(/\bCc\b/g, "CC")
    .replace(/\bBcc\b/g, "BCC")
    .replace(/\b(?:Ip|Dns|Dkim|Dmarc|Spf|Mx|Sms)\b/g, (word) => word.toUpperCase());
}

// Editors keep wire values in collection rows and flatten only the row being edited.
// This keeps nested arrays and typed values intact when navigating back and forth.
export function formValues(fields: Field[], body: Values, prefix = ""): Values {
  return Object.fromEntries(
    fields.flatMap((field) => {
      const value = body[field.name];
      if (value === undefined) return [];
      const key = prefix + field.name;
      if (field.kind === "object") return Object.entries(formValues(field.fields ?? [], value as Values, key + "."));
      if (field.kind === "date") return [[key, new Date(String(value))]];
      if (field.kind === "list" && !field.values?.length && Array.isArray(value)) return [[key, value.join("\n")]];
      if (field.kind === "map") {
        const entries = Object.entries(value as Values);
        return [
          [
            key,
            entries.every(([, item]) => typeof item === "string")
              ? entries.map(([key, value]) => ({ key, value }))
              : JSON.stringify(value),
          ],
        ];
      }
      return [[key, value]];
    }),
  );
}

export function readPath(value: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (current, key) => (current && typeof current === "object" ? (current as Values)[key] : undefined),
      value,
    );
}

export function objectFields(field: Field, values: Values, prefix = ""): Field[] {
  const variant = field.variants?.find((variant) =>
    variant.values.includes(
      String(
        values[prefix + variant.field] ?? field.fields?.find((child) => child.name === variant.field)?.const ?? "",
      ),
    ),
  );
  const selectors = new Map<string, string[]>();
  for (const branch of field.variants ?? [])
    selectors.set(branch.field, [...new Set([...(selectors.get(branch.field) ?? []), ...branch.values])]);
  const fields = variant
    ? variant.fields
    : (field.fields ?? []).filter((child) =>
        (field.variants ?? []).every((branch) => branch.fields.some((candidate) => candidate.name === child.name)),
      );
  // The shared base enum can be broader than this object's oneOf branches.
  // Keep the selector editable, but only offer values with a matching branch.
  return fields.map((child) => {
    const choices = selectors.get(child.name);
    if (!choices) return child;
    const original = field.fields?.find((candidate) => candidate.name === child.name) ?? child;
    return { ...original, values: choices };
  });
}

// Raycast stores flat form IDs. The catalog owns nesting; user-supplied keys
// never become arbitrary object paths.
export function formBody(fields: Field[], values: Values, prefix = ""): Values {
  const body: Values = {};
  for (const field of fields) {
    const key = prefix + field.name;
    let value = values[key];
    if (field.kind === "object") {
      const children = objectFields(field, values, key + ".");
      const active = Object.entries(values).some(([name, val]) => name.startsWith(key + ".") && present(val));
      if (!active && !field.required) continue;
      value = formBody(children, values, key + ".");
      if (Object.keys(value as Values).length === 0 && !field.required) continue;
    } else {
      if (!present(value) && field.const !== undefined) value = field.const;
      if (!present(value)) {
        if (field.required) throw new FieldError(key, `${label(field.name)} is required.`);
        continue;
      }
      value = parseValue(field, value, key);
    }
    body[field.name] = value;
  }
  return body;
}

function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0);
}

function parseValue(field: Field, raw: unknown, key: string): unknown {
  const fail = (message: string): never => {
    throw new FieldError(key, message);
  };
  if (field.kind === "json") {
    let value: unknown;
    try {
      value = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return fail("Enter valid JSON.");
    }
    try {
      validateJson(field, value, key);
    } catch (error) {
      // Nested paths explain the failure, but the native editor has one field ID.
      if (error instanceof FieldError) throw new FieldError(key, error.message);
      throw error;
    }
    return value;
  }
  if (field.kind === "map") {
    let value: unknown;
    if (Array.isArray(raw)) {
      const entries = raw as MapEntry[];
      const names = new Set<string>();
      value = Object.fromEntries(
        entries
          .filter((entry) => entry.key !== "" || entry.value !== "")
          .map((entry) => {
            const name = entry.key.trim();
            if (!name) return fail("Enter a name for each value.");
            if (names.has(name)) return fail(`Duplicate name: ${name}.`);
            names.add(name);
            return [name, entry.value];
          }),
      );
    } else {
      try {
        value = typeof raw === "string" ? JSON.parse(raw) : raw;
      } catch {
        return fail("Enter a valid JSON object.");
      }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return fail("Enter an object with named values.");
    const entries = Object.entries(value);
    if (field.maxProperties !== undefined && entries.length > field.maxProperties)
      return fail(`Enter no more than ${field.maxProperties} values.`);
    for (const [, entry] of entries) {
      if (field.mapValue) {
        if (typeof entry !== "string") return fail("Each value must be text.");
        parseValue(field.mapValue, entry, key);
      }
    }
    return value;
  }
  if (field.kind === "files") {
    let value: unknown;
    try {
      value = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return fail("Enter a valid JSON array of attachments.");
    }
    if (!Array.isArray(value)) return fail("Select files or enter an attachment array.");
    if (field.maxItems !== undefined && value.length > field.maxItems)
      return fail(`Select no more than ${field.maxItems} files.`);
    if (field.minItems !== undefined && value.length < field.minItems)
      return fail(`Select at least ${field.minItems} files.`);
    return value.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item))
        return fail("Each attachment must contain a filename and content.");
      return formBody(field.fields ?? [], item);
    });
  }
  if (field.kind === "date") {
    const date = raw instanceof Date ? raw : new Date(String(raw));
    if (Number.isNaN(date.getTime())) return fail("Enter a valid date and time.");
    return date.toISOString();
  }
  if (field.kind === "boolean") {
    if (typeof raw === "boolean") return raw;
    if (raw === "true" || raw === "false") return raw === "true";
    return fail("Select Yes or No.");
  }
  if (field.kind === "integer" || field.kind === "number") {
    const number = typeof raw === "number" ? raw : Number(String(raw).trim());
    if (
      !Number.isFinite(number) ||
      String(raw).trim() === "" ||
      (field.kind === "integer" && !Number.isInteger(number))
    )
      return fail("Enter a valid number.");
    if (field.minimum !== undefined && number < field.minimum) return fail(`Enter at least ${field.minimum}.`);
    if (field.maximum !== undefined && number > field.maximum) return fail(`Enter no more than ${field.maximum}.`);
    return number;
  }
  if (field.kind === "list") {
    // One address per line preserves display names containing commas.
    const items = Array.isArray(raw)
      ? raw.map(String)
      : String(raw)
          .split(/\r?\n/)
          .map((item) => item.trim())
          .filter(Boolean);
    if (field.minItems !== undefined && items.length < field.minItems)
      return fail(`Enter at least ${field.minItems} items.`);
    if (field.maxItems !== undefined && items.length > field.maxItems)
      return fail(`Enter no more than ${field.maxItems} items.`);
    if (field.values?.length && items.some((item) => !field.values?.includes(item)))
      return fail("Select an available value.");
    return items;
  }
  const text = String(raw);
  if (
    field.format === "hostname" &&
    (text.length > 253 || !text.split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)))
  )
    return fail("Enter a domain name such as mail.example.com, without a URL or path.");
  if (field.const !== undefined && text !== field.const) return fail(`Use ${field.const}.`);
  const length = [...text].length;
  if (field.minLength !== undefined && length < field.minLength)
    return fail(`Enter at least ${field.minLength} characters.`);
  if (field.maxLength !== undefined && length > field.maxLength)
    return fail(`Enter no more than ${field.maxLength} characters.`);
  if (field.kind === "enum" && !field.values?.includes(text)) return fail("Select an available value.");
  if (field.pattern && !new RegExp(field.pattern, "u").test(text))
    return fail(`${label(field.name)} does not match the required format.`);
  return text;
}

// JSON editors use the same generated types and limits as native controls.
// Validate without coercion so a number cannot become a string in a nested item.
function validateJson(field: Field, value: unknown, key: string): void {
  const fail = (message: string): never => {
    throw new FieldError(key, `${key}: ${message}`);
  };
  if (value === null && field.nullable) return;
  if (field.valueType === "array") {
    if (!Array.isArray(value)) return fail("Enter an array.");
    if (field.minItems !== undefined && value.length < field.minItems)
      return fail(`Enter at least ${field.minItems} items.`);
    if (field.maxItems !== undefined && value.length > field.maxItems)
      return fail(`Enter no more than ${field.maxItems} items.`);
    if (field.items) value.forEach((item, index) => validateJson(field.items!, item, `${key}[${index}]`));
  } else if (field.valueType === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return fail("Enter an object.");
    const record = value as Values;
    if (field.maxProperties !== undefined && Object.keys(record).length > field.maxProperties)
      return fail(`Enter no more than ${field.maxProperties} values.`);
    const fields = objectFields(field, record);
    for (const child of fields) {
      if (!Object.hasOwn(record, child.name)) {
        if (child.required) fail(`${label(child.name)} is required.`);
        continue;
      }
      validateJson(child, record[child.name], `${key}.${child.name}`);
    }
    for (const [name, item] of Object.entries(record)) {
      if (fields.some((child) => child.name === name)) continue;
      if (field.allowExtra === false) fail(`Unknown field: ${name}.`);
      if (field.mapValue) validateJson(field.mapValue, item, `${key}.${name}`);
    }
  } else if (field.valueType) {
    const type = field.valueType === "integer" ? "number" : field.valueType;
    if (typeof value !== type) fail(`Expected ${type}.`);
    // Primitive form parsing owns enum, length, pattern and numeric constraints.
    parseValue(
      {
        ...field,
        kind: field.kind === "json" ? (field.valueType as Field["kind"]) : field.kind,
      },
      value,
      key,
    );
  }
}

export function validateContent(operation: Route, body: Values): void {
  for (const fields of operation.excludedTogether ?? []) {
    if (fields.every((name) => Object.hasOwn(body, name)))
      throw new FieldError(fields[0], `${fields.map(label).join(" and ")} cannot be used together.`);
  }
}

export function display(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);
}

export function displayAddress(value: unknown): string {
  if (Array.isArray(value)) return value.map(displayAddress).join(", ");
  if (!value || typeof value !== "object") return display(value);
  const address = value as Values;
  if (typeof address.email === "string") {
    return typeof address.name === "string" && address.name ? `${address.name} <${address.email}>` : address.email;
  }
  for (const key of ["phone_number", "bsuid", "opaque_user_id", "apple_business_id"]) {
    if (typeof address[key] === "string") return address[key];
  }
  return display(value);
}
