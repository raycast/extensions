import { MetadataCache } from "./cache";
import { buildRecordDomain, getAvailableFilters } from "./domain";
import { asOdooError, isAbortError, OdooError } from "./errors";
import { MenuEntry, normalizeMenus } from "./menus";
import { createTransport } from "./transport/detect";
import { FetchLike } from "./transport/http";
import { OdooTransport } from "./transport/types";
import { ApiMode, ConnectionInfo, Domain, FieldMeta, ModelConfig, OdooRecord, Profile, SearchOptions } from "./types";

export const FIELDS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const MULTI_COMPANY_CACHE_KEY = "multi-company";
export const MULTI_COMPANY_CACHE_TTL_MS = 60 * 60 * 1000;
export const MENUS_CACHE_KEY = "menus:v2";
export const MENUS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface OdooClientOptions {
  profile: Profile;
  apiMode?: ApiMode;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  cache?: MetadataCache;
  userAgent?: string;
  transport?: OdooTransport;
  allowInsecureLoopback?: boolean;
}

export class OdooClient {
  private transportPromise?: Promise<OdooTransport>;
  private fieldsPromises = new Map<string, Promise<Record<string, FieldMeta>>>();
  private blockedFields = new Map<string, Set<string>>();
  private multiCompany?: boolean;
  private multiCompanyPromise?: Promise<boolean>;
  private menus?: MenuEntry[];
  private menusPromise?: Promise<MenuEntry[]>;

  constructor(private readonly options: OdooClientOptions) {}

  async isMultiCompany(signal?: AbortSignal): Promise<boolean> {
    if (this.multiCompany !== undefined) {
      return this.multiCompany;
    }
    const cached = this.options.cache?.get<boolean>(MULTI_COMPANY_CACHE_KEY);
    if (cached !== undefined) {
      this.multiCompany = cached;
      return cached;
    }
    if (this.multiCompanyPromise) {
      return this.multiCompanyPromise;
    }
    const promise = this.run("res.company", signal, (transport) =>
      transport.searchRead("res.company", [], { fields: ["id"], limit: 2 }, signal),
    )
      .then((companies) => {
        const multiCompany = companies.length > 1;
        this.multiCompany = multiCompany;
        this.options.cache?.set(MULTI_COMPANY_CACHE_KEY, multiCompany, MULTI_COMPANY_CACHE_TTL_MS);
        return multiCompany;
      })
      .catch((error) => {
        if (isAbortError(error)) {
          throw error;
        }
        this.multiCompany = false;
        return false;
      })
      .finally(() => {
        this.multiCompanyPromise = undefined;
      });
    this.multiCompanyPromise = promise;
    return promise;
  }

  private blockedFor(model: string): Set<string> {
    let blocked = this.blockedFields.get(model);
    if (!blocked) {
      blocked = new Set<string>();
      this.blockedFields.set(model, blocked);
    }
    return blocked;
  }

  private async withOptionalFieldFallback<T>(
    model: string,
    fields: string[],
    optionalFields: string[] | undefined,
    action: (requestFields: string[]) => Promise<T>,
  ): Promise<T> {
    const blocked = this.blockedFor(model);
    const optional = new Set(optionalFields ?? []);
    const allowedFields = fields.filter((field) => !blocked.has(field));
    const requestFields = allowedFields.length > 0 ? allowedFields : ["id"];
    const requestedOptional = fields.filter((field) => optional.has(field) && !blocked.has(field));

    try {
      return await action(requestFields);
    } catch (error) {
      const err = asOdooError(error, model);
      if (err.kind !== "forbidden" || requestedOptional.length === 0) {
        throw error;
      }
      for (const field of requestedOptional) {
        blocked.add(field);
      }
      const retryFields = fields.filter((field) => !blocked.has(field));
      return action(retryFields.length > 0 ? retryFields : ["id"]);
    }
  }

  getTransport(signal?: AbortSignal): Promise<OdooTransport> {
    if (this.options.transport) {
      return Promise.resolve(this.options.transport);
    }
    if (!this.transportPromise) {
      this.transportPromise = createTransport({
        profile: this.options.profile,
        apiMode: this.options.apiMode ?? "auto",
        signal: signal ?? this.options.signal,
        fetchImpl: this.options.fetchImpl,
        cache: this.options.cache,
        userAgent: this.options.userAgent,
        allowInsecureLoopback: this.options.allowInsecureLoopback,
      }).catch((error) => {
        this.transportPromise = undefined;
        throw error;
      });
    }
    return this.transportPromise;
  }

  private async run<T>(
    model: string,
    signal: AbortSignal | undefined,
    fn: (transport: OdooTransport) => Promise<T>,
  ): Promise<T> {
    try {
      const transport = await this.getTransport(signal);
      return await fn(transport);
    } catch (error) {
      if (isAbortError(error)) {
        throw error;
      }
      const err = asOdooError(error, model);
      if (err.model) {
        throw err;
      }
      throw new OdooError(err.kind, err.message, {
        hint: err.hint,
        model,
        status: err.status,
        rpcName: err.rpcName,
        recordId: err.recordId,
        cause: err,
      });
    }
  }

  async searchRead<T extends OdooRecord>(
    model: string,
    domain: Domain,
    options: SearchOptions,
    signal?: AbortSignal,
  ): Promise<T[]> {
    return this.run(model, signal, (transport) => transport.searchRead<T>(model, domain, options, signal));
  }

  async searchRecords<T extends OdooRecord>(
    config: ModelConfig,
    query: string,
    filterKey: string | undefined,
    limit: number,
    signal?: AbortSignal,
  ): Promise<T[]> {
    let meta: Record<string, FieldMeta> | undefined;
    try {
      const fetched = await this.fieldsGet(config.model);
      if (Object.keys(fetched).length > 0) {
        meta = fetched;
      }
    } catch (error) {
      if (isAbortError(error)) {
        throw error;
      }
    }

    const available = (field: string) => !meta || Boolean(meta[field]);
    const availableRelationPath = (path: string) => !meta || Boolean(meta[path.split(".")[0]]);
    const searchFields = meta
      ? [...config.searchFields.filter(available), ...(config.relationSearchFields ?? []).filter(availableRelationPath)]
      : [...config.searchFields, ...(config.relationSearchFields ?? [])];
    if (query.trim().length > 0 && searchFields.length === 0) {
      return [];
    }
    const showCompany = Boolean(config.companyField) && (await this.isMultiCompany(signal));
    const configuredFields = [
      ...config.listFields,
      config.titleField,
      ...(config.subtitleFields ?? []),
      ...config.columns.map((column) => column.field),
      ...(showCompany && config.companyField ? [config.companyField] : []),
    ];
    const fields = Array.from(new Set(configuredFields.filter(available)));
    if (fields.length === 0) {
      fields.push("display_name");
    }
    const searchConfig = {
      ...config,
      searchFields,
      filters: meta ? getAvailableFilters(config, meta) : config.filters,
    };
    const domain = buildRecordDomain(searchConfig, query, filterKey);
    return this.withOptionalFieldFallback(config.model, fields, config.optionalFields, (requestFields) =>
      this.searchRead<T>(config.model, domain, { fields: requestFields, limit, order: config.orderBy }, signal),
    );
  }

  async getRecord<T extends OdooRecord>(
    model: string,
    id: number,
    fields: string[],
    signal?: AbortSignal,
    optionalFields?: string[],
  ): Promise<T> {
    const rows = await this.withOptionalFieldFallback(model, fields, optionalFields, (requestFields) =>
      this.run(model, signal, (transport) => transport.read<T>(model, [id], requestFields, signal)),
    );
    const record = rows[0];
    if (!record) {
      throw new OdooError("not_found", `Record ${id} was not found in ${model}`, { model, recordId: id });
    }
    return record;
  }

  async fieldsGet(model: string, signal?: AbortSignal): Promise<Record<string, FieldMeta>> {
    const cacheKey = `fields:${model}`;
    const cached = this.options.cache?.get<Record<string, FieldMeta>>(cacheKey);
    if (cached) {
      return cached;
    }
    const pending = this.fieldsPromises.get(model);
    if (pending) {
      return pending;
    }
    const promise = this.run(model, signal, (transport) => transport.fieldsGet(model, undefined, signal))
      .then((result) => {
        this.options.cache?.set(cacheKey, result, FIELDS_CACHE_TTL_MS);
        return result;
      })
      .finally(() => {
        this.fieldsPromises.delete(model);
      });
    this.fieldsPromises.set(model, promise);
    return promise;
  }

  async nameSearch(
    model: string,
    query: string,
    options?: { limit?: number; domain?: Domain },
    signal?: AbortSignal,
  ): Promise<Array<[number, string]>> {
    return this.run(model, signal, (transport) => transport.nameSearch(model, query, options, signal));
  }

  async searchCount(model: string, domain: Domain, signal?: AbortSignal): Promise<number> {
    return this.run(model, signal, (transport) => transport.searchCount(model, domain, signal));
  }

  async testConnection(signal?: AbortSignal): Promise<ConnectionInfo> {
    return this.run("res.company", signal, async (transport) => {
      await transport.testConnection(signal);
      return { mode: transport.mode };
    });
  }

  async getMenus(signal?: AbortSignal): Promise<MenuEntry[]> {
    if (this.menus) {
      return this.menus;
    }
    const cached = this.options.cache?.get<MenuEntry[]>(MENUS_CACHE_KEY);
    if (cached) {
      this.menus = cached;
      return cached;
    }
    if (this.menusPromise) {
      return this.menusPromise;
    }
    const promise = this.run("ir.ui.menu", signal, (transport) => transport.loadMenus(signal))
      .then((raw) => {
        const menus = normalizeMenus(raw);
        this.menus = menus;
        this.options.cache?.set(MENUS_CACHE_KEY, menus, MENUS_CACHE_TTL_MS);
        return menus;
      })
      .finally(() => {
        this.menusPromise = undefined;
      });
    this.menusPromise = promise;
    return promise;
  }
}
