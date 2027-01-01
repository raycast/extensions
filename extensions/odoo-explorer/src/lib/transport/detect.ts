import { MetadataCache } from "../cache";
import { asOdooError, isAbortError, OdooError, OdooErrorKind } from "../errors";
import { ApiMode, TransportMode } from "../types";
import { Json2Transport, TransportConfig } from "./json2";
import { JsonRpcTransport } from "./jsonrpc";
import { OdooTransport } from "./types";

export const TRANSPORT_CACHE_KEY = "transport";
export const TRANSPORT_CACHE_TTL_MS = 60 * 60 * 1000;

export interface CreateTransportOptions extends TransportConfig {
  apiMode: ApiMode;
  signal?: AbortSignal;
  cache?: MetadataCache;
}

export function transportForMode(mode: TransportMode, config: TransportConfig): OdooTransport {
  return mode === "json2" ? new Json2Transport(config) : new JsonRpcTransport(config);
}

const KIND_PRIORITY: Record<OdooErrorKind, number> = {
  network: 7,
  timeout: 7,
  auth: 6,
  insecure_url: 6,
  plan_restricted: 5,
  redirect: 5,
  forbidden: 4,
  not_found: 3,
  validation: 2,
  server: 1,
  unknown: 0,
};

function pickInformativeError(first: OdooError, second: OdooError): OdooError {
  return KIND_PRIORITY[second.kind] > KIND_PRIORITY[first.kind] ? second : first;
}

export async function createTransport(options: CreateTransportOptions): Promise<OdooTransport> {
  const { apiMode, signal, cache, ...config } = options;

  if (apiMode === "json2" || apiMode === "jsonrpc") {
    return transportForMode(apiMode, config);
  }

  const cached = cache?.get<TransportMode>(TRANSPORT_CACHE_KEY);
  if (cached === "json2" || cached === "jsonrpc") {
    return transportForMode(cached, config);
  }

  const json2 = new Json2Transport(config);
  try {
    await json2.searchRead("res.company", [], { fields: ["id"], limit: 1 }, signal);
    cache?.set(TRANSPORT_CACHE_KEY, "json2", TRANSPORT_CACHE_TTL_MS);
    return json2;
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    const json2Error = asOdooError(error);
    if (json2Error.kind === "network" || json2Error.kind === "timeout") {
      throw json2Error;
    }

    const legacy = new JsonRpcTransport(config);
    try {
      await legacy.searchRead("res.company", [], { fields: ["id"], limit: 1 }, signal);
      cache?.set(TRANSPORT_CACHE_KEY, "jsonrpc", TRANSPORT_CACHE_TTL_MS);
      return legacy;
    } catch (legacyRaw) {
      if (isAbortError(legacyRaw)) {
        throw legacyRaw;
      }
      throw pickInformativeError(json2Error, asOdooError(legacyRaw));
    }
  }
}
