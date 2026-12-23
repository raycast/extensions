import { Domain, FieldMeta, OdooRecord, SearchOptions, TransportMode } from "../types";

export interface OdooTransport {
  readonly mode: TransportMode;
  searchRead<T extends OdooRecord>(
    model: string,
    domain: Domain,
    options: SearchOptions,
    signal?: AbortSignal,
  ): Promise<T[]>;
  nameSearch(
    model: string,
    query: string,
    options?: { limit?: number; domain?: Domain },
    signal?: AbortSignal,
  ): Promise<Array<[number, string]>>;
  fieldsGet(model: string, attributes?: string[], signal?: AbortSignal): Promise<Record<string, FieldMeta>>;
  read<T extends OdooRecord>(model: string, ids: number[], fields: string[], signal?: AbortSignal): Promise<T[]>;
  searchCount(model: string, domain: Domain, signal?: AbortSignal): Promise<number>;
  loadMenus(signal?: AbortSignal): Promise<unknown>;
  testConnection(signal?: AbortSignal): Promise<void>;
}
