import { cleanServerMessage, errorFromRpcName, OdooError } from "../errors";
import { Domain, FieldMeta, OdooRecord, Profile, SearchOptions, TransportMode } from "../types";
import { validateSecureBaseUrl } from "../url";
import { fetchJson, FetchLike } from "./http";
import { OdooTransport } from "./types";

export interface TransportConfig {
  profile: Profile;
  fetchImpl?: FetchLike;
  userAgent?: string;
  allowInsecureLoopback?: boolean;
}

export const DEFAULT_USER_AGENT = "odoo-explorer/1.0";

export const DEFAULT_FIELD_ATTRIBUTES = [
  "string",
  "type",
  "relation",
  "selection",
  "required",
  "readonly",
  "currency_field",
];

export class Json2Transport implements OdooTransport {
  readonly mode: TransportMode = "json2";
  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private readonly userAgent: string;

  constructor(private readonly config: TransportConfig) {
    this.fetchImpl = config.fetchImpl ?? ((input, init) => fetch(input, init));
    this.baseUrl = validateSecureBaseUrl(config.profile.url, {
      allowInsecureLoopback: config.allowInsecureLoopback,
    });
    this.userAgent = config.userAgent ?? DEFAULT_USER_AGENT;
  }

  async call<T>(model: string, method: string, params: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
    const url = `${this.baseUrl}/json/2/${encodeURIComponent(model)}/${encodeURIComponent(method)}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `bearer ${this.config.profile.apiKey}`,
      "User-Agent": this.userAgent,
    };
    if (this.config.profile.database) {
      headers["X-Odoo-Database"] = this.config.profile.database;
    }

    const response = await fetchJson(
      this.fetchImpl,
      url,
      { method: "POST", headers, body: JSON.stringify(params) },
      { signal },
    );

    if (!response.ok) {
      const body = (response.json ?? {}) as { name?: string; message?: string };
      const rawMessage = body.message || response.text || `HTTP ${response.status}`;
      const message = cleanServerMessage(rawMessage) || `HTTP ${response.status}`;
      const error = errorFromRpcName(body.name, message, response.status, model);
      throw error;
    }

    if (response.json === undefined && response.text.trim() !== "") {
      throw new OdooError("validation", "Unexpected non-JSON response from Odoo", { status: response.status, model });
    }

    return response.json as T;
  }

  async searchRead<T extends OdooRecord>(
    model: string,
    domain: Domain,
    options: SearchOptions,
    signal?: AbortSignal,
  ): Promise<T[]> {
    const params: Record<string, unknown> = { domain, fields: options.fields };
    if (options.limit !== undefined) {
      params.limit = options.limit;
    }
    if (options.offset !== undefined) {
      params.offset = options.offset;
    }
    if (options.order) {
      params.order = options.order;
    }
    if (options.context) {
      params.context = options.context;
    }
    const result = await this.call<T[]>(model, "search_read", params, signal);
    return Array.isArray(result) ? result : [];
  }

  async nameSearch(
    model: string,
    query: string,
    options: { limit?: number; domain?: Domain } = {},
    signal?: AbortSignal,
  ): Promise<Array<[number, string]>> {
    const params: Record<string, unknown> = { name: query };
    if (options.domain?.length) {
      params.domain = options.domain;
    }
    if (options.limit !== undefined) {
      params.limit = options.limit;
    }
    const result = await this.call<Array<[number, string]>>(model, "name_search", params, signal);
    return Array.isArray(result) ? result : [];
  }

  async fieldsGet(
    model: string,
    attributes: string[] = DEFAULT_FIELD_ATTRIBUTES,
    signal?: AbortSignal,
  ): Promise<Record<string, FieldMeta>> {
    const result = await this.call<Record<string, FieldMeta>>(model, "fields_get", { attributes }, signal);
    return result ?? {};
  }

  async read<T extends OdooRecord>(model: string, ids: number[], fields: string[], signal?: AbortSignal): Promise<T[]> {
    const result = await this.call<T[]>(model, "read", { ids, fields }, signal);
    return Array.isArray(result) ? result : [];
  }

  async searchCount(model: string, domain: Domain, signal?: AbortSignal): Promise<number> {
    const result = await this.call<number>(model, "search_count", { domain }, signal);
    return typeof result === "number" ? result : 0;
  }

  async loadMenus(signal?: AbortSignal): Promise<unknown> {
    return this.call<unknown>("ir.ui.menu", "load_web_menus", { debug: false }, signal);
  }

  async testConnection(signal?: AbortSignal): Promise<void> {
    await this.searchRead("res.company", [], { fields: ["id"], limit: 1 }, signal);
  }
}
