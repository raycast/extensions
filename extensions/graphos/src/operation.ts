import { Kind, parse, type TypeNode } from "graphql/language";
import { maskUnquotedPlaceholders } from "./placeholders";

export type OperationHeader = { name: string; value: string };

export type OperationRequest = {
  endpoint: string;
  query: string;
  operationName?: string;
  variables: string;
  headers: OperationHeader[];
};

export class UnsupportedOperationError extends Error {
  constructor() {
    super("Not supported in Raycast — open in Studio");
  }
}

function isUpload(type: TypeNode): boolean {
  if (type.kind !== Kind.NAMED_TYPE) {
    return isUpload(type.type);
  }
  return type.name.value === "Upload" || type.name.value === "FileUpload";
}

export function parseOperationDocument(query: string) {
  if (!query.trim()) {
    throw new Error("Enter a GraphQL operation.");
  }
  const document = parse(query, { noLocation: true });
  const operations = document.definitions.filter((definition) => definition.kind === Kind.OPERATION_DEFINITION);
  if (operations.length === 0) {
    throw new Error("Include an operation, not just fragments.");
  }
  const names = operations.map((operation) => operation.name?.value);
  if (operations.length > 1 && (names.includes(undefined) || new Set(names).size !== names.length)) {
    throw new Error("Give each operation a unique name.");
  }
  return { document, operations };
}

export function operationNames(query: string): string[] {
  try {
    return parseOperationDocument(query).operations.flatMap(({ name }) => (name ? [name.value] : []));
  } catch {
    // The document can be incomplete while typing. Report syntax errors on submission.
    return [];
  }
}

export function clipboardOperation(query: string) {
  const { operations } = parseOperationDocument(maskUnquotedPlaceholders(query));
  function template(op: (typeof operations)[number]) {
    const required = (op.variableDefinitions ?? [])
      .filter((def) => def.type.kind === Kind.NON_NULL_TYPE && !def.defaultValue)
      .map((def) => [def.variable.name.value, null]);
    return required.length ? JSON.stringify(Object.fromEntries(required), null, 2) : "";
  }
  if (operations.length === 1) return { query, variables: template(operations[0]) };
  const templates = new Map(operations.map((op) => [op.name?.value ?? "", template(op)]));
  return { query, variables: "", templates };
}

export function parseVariables(text: string): Record<string, unknown> {
  if (!text.trim()) {
    return {};
  }
  let variables;
  try {
    variables = JSON.parse(text);
  } catch {
    throw new Error("Variables must be valid JSON.");
  }
  if (!variables || typeof variables !== "object" || Array.isArray(variables)) {
    throw new Error("Variables must be a JSON object.");
  }
  return variables;
}

function requestHeaders(rows: OperationHeader[]): Headers {
  const headers = new Headers({ "Content-Type": "application/json" });
  for (const [index, row] of rows.entries()) {
    const name = row.name.trim();
    if (!name && !row.value) {
      continue;
    }
    try {
      headers.set(name, row.value);
    } catch {
      throw new Error(`Check the name and value of header ${index + 1}.`);
    }
  }
  if (headers.get("content-type")?.toLowerCase().startsWith("multipart/")) {
    throw new UnsupportedOperationError();
  }
  return headers;
}

const REQUEST_TIMEOUT_MS = 30_000;

export type OperationResponse = {
  status: number;
  elapsedMs: number;
  body: string;
};

export function parseEndpoint(value: string): URL | undefined {
  const url = URL.parse(value);
  if (url && (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password) {
    return url;
  }
}

export function overrideOrigin(endpoint: string, variantEndpoint: string): string | undefined {
  const url = parseEndpoint(endpoint);
  return url && url.origin !== parseEndpoint(variantEndpoint)?.origin ? url.origin : undefined;
}

export function selectOperation(query: string, operationName?: string) {
  const { operations } = parseOperationDocument(query);
  const selected = operations.length === 1 ? operations[0] : operations.find((op) => op.name?.value === operationName);
  if (!selected) {
    throw new Error("Choose an operation to run.");
  }
  if (selected.operation === "subscription" || selected.variableDefinitions?.some(({ type }) => isUpload(type))) {
    throw new UnsupportedOperationError();
  }

  return selected;
}

export async function sendOperation(request: OperationRequest): Promise<OperationResponse> {
  const selected = selectOperation(request.query, request.operationName);
  const endpoint = parseEndpoint(request.endpoint);
  if (!endpoint) {
    throw new Error("Enter an HTTP or HTTPS endpoint without embedded credentials.");
  }

  const body = {
    query: request.query,
    variables: parseVariables(request.variables),
    operationName: selected.name?.value ?? null,
  };
  const headers = requestHeaders(request.headers);
  const start = performance.now();
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal,
    });
    const text = await response.text();
    return { status: response.status, elapsedMs: Math.round(performance.now() - start), body: text };
  } catch (error) {
    if (signal.aborted) {
      throw new Error(
        `No complete response after ${REQUEST_TIMEOUT_MS / 1000} seconds. The endpoint may still process the operation.`,
      );
    }
    throw error;
  }
}
