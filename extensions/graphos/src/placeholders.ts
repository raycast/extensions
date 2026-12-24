import type { OperationHeader, OperationRequest } from "./operation";
import type { PlaceholderValues } from "./variant-settings";

const placeholder = /\{\{\s*([\w.-]+)\s*\}\}/g;

export function placeholderNames({
  query,
  variables,
  headers,
}: Pick<OperationRequest, "query" | "variables" | "headers">): string[] {
  const names = new Set<string>();
  for (const text of [query, variables, ...headers.flatMap(({ name, value }) => [name, value])]) {
    for (const match of text.matchAll(placeholder)) {
      names.add(match[1]);
    }
  }
  return [...names];
}

export function validateVariantHeaders(headers: OperationHeader[]) {
  const rows = headers
    .map(({ name, value }) => ({ name: name.trim(), value }))
    .filter(({ name, value }) => name || value);
  const names = new Set<string>();
  for (const [index, { name, value }] of rows.entries()) {
    if (names.has(name.toLowerCase())) {
      throw new Error("Enter each header name only once.");
    }
    try {
      new Headers([[name.replace(placeholder, "x"), value]]);
    } catch {
      throw new Error(`Check the name and value of header ${index + 1}.`);
    }
    names.add(name.toLowerCase());
  }
  return rows;
}

export function mergeHeaders(variantHeaders: OperationHeader[], formHeaders: OperationHeader[]) {
  const overrides = new Set(formHeaders.map(({ name }) => name.trim().toLowerCase()));
  return [...variantHeaders.filter(({ name }) => !overrides.has(name.toLowerCase())), ...formHeaders];
}

function substitute(text: string, values: PlaceholderValues, literal?: "string" | "block"): string {
  return text.replace(placeholder, (_, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name] : "";
    if (!value) {
      throw new Error(`Enter a value for {{${name}}}.`);
    }
    if (literal === "block") {
      return value.replaceAll('"""', '\\"""');
    }
    return literal === "string" ? JSON.stringify(value).slice(1, -1) : value;
  });
}

const literals = /(#[^\r\n]*|"""(?:\\"""|(?!""")[\s\S])*"""|"(?:[^"\\]|\\.)*")/g;

export function maskUnquotedPlaceholders(text: string) {
  return text
    .split(literals)
    .map((part, index) => (index % 2 ? part : part.replace(placeholder, "null")))
    .join("");
}

// Escape values inside string literals, but keep unquoted inputs such as {{limit}} numeric.
export function fillDocument(text: string, values: PlaceholderValues): string {
  return text
    .split(literals)
    .map((part, index) => {
      if (index % 2 === 0 || part.startsWith("#")) {
        return substitute(part, values);
      }
      return substitute(part, values, part.startsWith('"""') ? "block" : "string");
    })
    .join("");
}

export function resolvePlaceholders(request: OperationRequest, values: PlaceholderValues): OperationRequest {
  return {
    ...request,
    query: fillDocument(request.query, values),
    variables: fillDocument(request.variables, values),
    headers: request.headers.map(({ name, value }) => ({
      name: substitute(name, values),
      value: substitute(value, values),
    })),
  };
}
