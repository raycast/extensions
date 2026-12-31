export type ApiMode = "auto" | "json2" | "jsonrpc";
export type TransportMode = "json2" | "jsonrpc";

export interface Profile {
  id: string;
  name: string;
  url: string;
  database: string;
  login: string;
  apiKey: string;
  createdAt: string;
}

export interface ProfileInput {
  name: string;
  url: string;
  database: string;
  login: string;
  apiKey: string;
}

export type DomainCondition = [string, string, unknown];
export type Domain = Array<DomainCondition | string>;

export interface OdooRecord {
  id: number;
  display_name?: string;
  [key: string]: unknown;
}

export interface FieldMeta {
  string: string;
  type: string;
  relation?: string;
  selection?: Array<[string, string]>;
  required?: boolean;
  readonly?: boolean;
  currency_field?: string;
}

export interface SearchOptions {
  fields: string[];
  limit?: number;
  offset?: number;
  order?: string;
  context?: Record<string, unknown>;
}

export type ColumnFormat = "text" | "money" | "date" | "datetime" | "state" | "boolean" | "integer";

export interface ColumnConfig {
  field: string;
  label?: string;
  format?: ColumnFormat;
  icon?: string;
  currencyField?: string;
}

export interface FilterConfig {
  key: string;
  title: string;
  domain: Domain;
}

export interface DetailRelationConfig {
  field: string;
  model: string;
  fields?: string[];
  labelField?: string;
  valueField?: string;
}

export interface ModelConfig {
  model: string;
  title: string;
  description?: string;
  icon?: string;
  titleField: string;
  titleFallback?: string;
  subtitleFields?: string[];
  searchFields: string[];
  /** Additional dotted relation paths used only for searching (e.g. "product_template_attribute_value_ids.name"). */
  relationSearchFields?: string[];
  listFields: string[];
  orderBy: string;
  filters: FilterConfig[];
  columns: ColumnConfig[];
  detailFields?: string[];
  detailRelations?: DetailRelationConfig[];
  optionalFields?: string[];
  companyField?: string;
  notInstalledHint?: string;
  searchPlaceholder?: string;
}

export interface ConnectionInfo {
  mode: TransportMode;
}

export interface StoredProfileState {
  profiles: Profile[];
  activeProfileId: string | null;
}
