import { cleanServerMessage, errorFromRpcName, OdooError } from "../errors";
import { Domain, FieldMeta, OdooRecord, SearchOptions, TransportMode } from "../types";
import { validateSecureBaseUrl } from "../url";
import { fetchJson, FetchLike } from "./http";
import { DEFAULT_FIELD_ATTRIBUTES, DEFAULT_USER_AGENT, TransportConfig } from "./json2";
import { OdooTransport } from "./types";

interface JsonRpcEnvelope<T> {
  result?: T;
  error?: {
    message?: string;
    data?: {
      name?: string;
      message?: string;
    };
  };
}

export class JsonRpcTransport implements OdooTransport {
  readonly mode: TransportMode = "jsonrpc";
  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private uid: number | null = null;
  private authPromise?: Promise<number>;

  constructor(private readonly config: TransportConfig) {
    this.fetchImpl = config.fetchImpl ?? ((input, init) => fetch(input, init));
    this.baseUrl = validateSecureBaseUrl(config.profile.url, {
      allowInsecureLoopback: config.allowInsecureLoopback,
    });
    this.userAgent = config.userAgent ?? DEFAULT_USER_AGENT;
  }

  invalidateAuth(): void {
    this.uid = null;
    this.authPromise = undefined;
  }

  private async rpc<T>(
    service: string,
    method: string,
    args: unknown[],
    signal?: AbortSignal,
    model?: string,
  ): Promise<T> {
    const url = `${this.baseUrl}/jsonrpc`;
    const body = {
      jsonrpc: "2.0",
      method: "call",
      params: { service, method, args },
      id: Math.floor(Math.random() * 1_000_000_000),
    };
    const response = await fetchJson(
      this.fetchImpl,
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": this.userAgent },
        body: JSON.stringify(body),
      },
      { signal },
    );

    const payload = response.json as JsonRpcEnvelope<T> | undefined;

    if (payload?.error) {
      const rpcName = payload.error.data?.name;
      const rawMessage = payload.error.data?.message || payload.error.message || "Odoo RPC error";
      const message = cleanServerMessage(rawMessage) || "Odoo RPC error";
      throw errorFromRpcName(rpcName, message, response.status, model);
    }

    if (!response.ok) {
      const message = cleanServerMessage(response.text) || `HTTP ${response.status}`;
      throw errorFromRpcName(undefined, message, response.status, model);
    }

    if (!payload) {
      throw new OdooError("validation", "Unexpected non-JSON response from Odoo", {
        status: response.status,
        model,
      });
    }

    return payload.result as T;
  }

  private async authenticate(signal?: AbortSignal): Promise<number> {
    if (this.uid !== null) {
      return this.uid;
    }
    if (this.authPromise) {
      return this.authPromise;
    }
    const { profile } = this.config;
    const promise = this.rpc<number | false>(
      "common",
      "authenticate",
      [profile.database, profile.login, profile.apiKey, {}],
      signal,
    )
      .then((uid) => {
        if (!uid) {
          throw new OdooError("auth", "Authentication failed. Check the database, login and API key.");
        }
        this.uid = uid;
        return uid;
      })
      .finally(() => {
        this.authPromise = undefined;
      });
    this.authPromise = promise;
    return promise;
  }

  private async executeKw<T>(
    model: string,
    method: string,
    args: unknown[],
    kwargs: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<T> {
    const uid = await this.authenticate(signal);
    const { profile } = this.config;
    return this.rpc<T>(
      "object",
      "execute_kw",
      [profile.database, uid, profile.apiKey, model, method, args, kwargs],
      signal,
      model,
    );
  }

  async searchRead<T extends OdooRecord>(
    model: string,
    domain: Domain,
    options: SearchOptions,
    signal?: AbortSignal,
  ): Promise<T[]> {
    const kwargs: Record<string, unknown> = { fields: options.fields };
    if (options.limit !== undefined) {
      kwargs.limit = options.limit;
    }
    if (options.offset !== undefined) {
      kwargs.offset = options.offset;
    }
    if (options.order) {
      kwargs.order = options.order;
    }
    if (options.context) {
      kwargs.context = options.context;
    }
    const result = await this.executeKw<T[]>(model, "search_read", [domain], kwargs, signal);
    return Array.isArray(result) ? result : [];
  }

  async nameSearch(
    model: string,
    query: string,
    options: { limit?: number; domain?: Domain } = {},
    signal?: AbortSignal,
  ): Promise<Array<[number, string]>> {
    const kwargs: Record<string, unknown> = { name: query };
    if (options.domain?.length) {
      kwargs.domain = options.domain;
    }
    if (options.limit !== undefined) {
      kwargs.limit = options.limit;
    }
    const result = await this.executeKw<Array<[number, string]>>(model, "name_search", [], kwargs, signal);
    return Array.isArray(result) ? result : [];
  }

  async fieldsGet(
    model: string,
    attributes: string[] = DEFAULT_FIELD_ATTRIBUTES,
    signal?: AbortSignal,
  ): Promise<Record<string, FieldMeta>> {
    const result = await this.executeKw<Record<string, FieldMeta>>(model, "fields_get", [], { attributes }, signal);
    return result ?? {};
  }

  async read<T extends OdooRecord>(model: string, ids: number[], fields: string[], signal?: AbortSignal): Promise<T[]> {
    const result = await this.executeKw<T[]>(model, "read", [ids], { fields }, signal);
    return Array.isArray(result) ? result : [];
  }

  async searchCount(model: string, domain: Domain, signal?: AbortSignal): Promise<number> {
    const result = await this.executeKw<number>(model, "search_count", [domain], {}, signal);
    return typeof result === "number" ? result : 0;
  }

  async loadMenus(signal?: AbortSignal): Promise<unknown> {
    return this.executeKw<unknown>("ir.ui.menu", "load_web_menus", [[], false], {}, signal);
  }

  async testConnection(signal?: AbortSignal): Promise<void> {
    await this.authenticate(signal);
    await this.searchRead("res.company", [], { fields: ["id"], limit: 1 }, signal);
  }
}
