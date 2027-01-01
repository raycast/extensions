export interface Field {
  name: string;
  title: string;
  description?: string;
  kind: "string" | "enum" | "integer" | "number" | "boolean" | "date" | "list" | "object" | "map" | "files" | "json";
  format?: string;
  valueType?: string;
  nullable?: boolean;
  pattern?: string;
  items?: Field;
  allowExtra?: boolean;
  required: boolean;
  values?: string[];
  fields?: Field[];
  mapValue?: Field;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  maxProperties?: number;
  joined?: boolean;
  const?: string;
  variants?: { field: string; values: string[]; fields: Field[] }[];
}

export interface Picker {
  route: string;
  value: string;
  label: string;
  status?: string;
  query?: Record<string, string>;
  excludedStatuses?: string[];
}

export interface Route {
  name: string;
  operationId: string;
  title: string;
  method: string;
  path: string;
  pathFields: Field[];
  query: Field[];
  body: Field[];
  scopes: string[];
  collection: boolean;
  paginated: boolean;
  idempotency: boolean;
  pickers?: Record<string, Picker>;
  excludedTogether?: string[][];
}

export type Values = Record<string, unknown>;
export interface MapEntry {
  key: string;
  value: string;
}
export interface Page {
  data: Values[];
  has_more: boolean;
  next_cursor?: string;
}
