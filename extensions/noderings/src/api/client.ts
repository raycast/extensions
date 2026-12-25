import { getPreferenceValues } from "@raycast/api";

export const API_BASE_URL = "https://api.noderings.com";
export const CONSOLE_BASE_URL = "https://noderings.com";

export interface NodeRingsPreferences {
  apiToken?: string;
  organizationId?: string;
}

export class NodeRingsApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "NodeRingsApiError";
    this.status = status;
  }
}

export type TldCategory =
  | "TLD_CATEGORY_UNSPECIFIED"
  | "TLD_CATEGORY_GENERIC"
  | "TLD_CATEGORY_COUNTRY"
  | "TLD_CATEGORY_TECH"
  | "TLD_CATEGORY_BUSINESS"
  | "TLD_CATEGORY_CREATIVE"
  | "TLD_CATEGORY_COMMUNITY"
  | "TLD_CATEGORY_GEOGRAPHIC"
  | "TLD_CATEGORY_LIFESTYLE"
  | "TLD_CATEGORY_SHOPPING"
  | "TLD_CATEGORY_OTHER";

export type DomainAvailability =
  | "DOMAIN_AVAILABILITY_UNSPECIFIED"
  | "DOMAIN_AVAILABILITY_AVAILABLE"
  | "DOMAIN_AVAILABILITY_TAKEN"
  | "DOMAIN_AVAILABILITY_PREMIUM"
  | "DOMAIN_AVAILABILITY_UNSUPPORTED"
  | "DOMAIN_AVAILABILITY_RESERVED"
  | "DOMAIN_AVAILABILITY_INVALID"
  | "DOMAIN_AVAILABILITY_BLOCKED"
  | "DOMAIN_AVAILABILITY_UNKNOWN";

export interface TldPrice {
  tld: string;
  currency: string;
  registerPrice: string;
  renewPrice: string;
  transferPrice: string;
  restorePrice?: string;
  privacyPrice?: string;
  isPromotion?: boolean;
  featured?: boolean;
  displayOrder?: number;
  minYears?: number;
  maxYears?: number;
  privacyAllowed?: boolean;
  dnssecAllowed?: boolean;
  transferSupported?: boolean;
  eligibility?: string;
  eligibilityNote?: string;
  category?: TldCategory;
  feeScheduleNote?: string;
}

export interface ListTldPricesResponse {
  tlds?: TldPrice[];
  totalCount?: number;
  page?: number;
  pageSize?: number;
  maintenanceNotice?: string;
}

export interface DomainSearchResult {
  name: string;
  tld?: string;
  availability?: DomainAvailability;
  reason?: string;
  exactMatch?: boolean;
  featured?: boolean;
  suggestion?: boolean;
  currency?: string;
  firstYearPrice?: string;
  renewalPrice?: string;
  transferPrice?: string;
  privacyPrice?: string;
  privacyAllowed?: boolean;
  dnssecAllowed?: boolean;
}

export interface SearchDomainsResponse {
  query?: string;
  normalizedLabel?: string;
  results?: DomainSearchResult[];
  maintenanceNotice?: string;
}

export interface CheckDomainsResponse {
  results?: DomainSearchResult[];
}

export type DnsZoneState =
  | "DNS_ZONE_STATE_UNSPECIFIED"
  | "DNS_ZONE_STATE_PENDING_NS"
  | "DNS_ZONE_STATE_ACTIVE"
  | "DNS_ZONE_STATE_DISABLED"
  | "DNS_ZONE_STATE_DELETING";

export type DnssecMode =
  "DNSSEC_MODE_UNSPECIFIED" | "DNSSEC_MODE_UNSIGNED" | "DNSSEC_MODE_SIGNED_DS_PENDING" | "DNSSEC_MODE_SIGNED_ACTIVE";

export interface DnsZone {
  id: string;
  name: string;
  state?: DnsZoneState;
  delegationOk?: boolean;
  geoEnabled?: boolean;
  dnssecMode?: DnssecMode;
  assignedNameservers?: string[];
  unicastNameservers?: string[];
  organizationId?: string;
}

export interface ListDnsZonesResponse {
  zones?: DnsZone[];
  totalCount?: number;
  page?: number;
  pageSize?: number;
}

export interface DnsRecord {
  name: string;
  type: string;
  ttl: number;
  rdata: string[];
  system?: boolean;
}

export interface ListDnsRecordsResponse {
  records?: DnsRecord[];
  totalCount?: number;
  page?: number;
  pageSize?: number;
  types?: string[];
}

export interface DnsGeoRecord {
  name: string;
  type: string;
  ttl?: number;
  defaultRdata?: string;
  continents?: Record<string, string>;
  countries?: Record<string, string>;
  regions?: Record<string, string>;
}

export interface ListDnsGeoRecordsResponse {
  records?: DnsGeoRecord[];
}

export type VmOperationStatus =
  | "OPERATION_STATUS_UNSPECIFIED"
  | "OPERATION_STATUS_CREATED"
  | "OPERATION_STATUS_STARTED"
  | "OPERATION_STATUS_STOPPED"
  | "OPERATION_STATUS_DELETED"
  | "OPERATION_STATUS_RESTARTED"
  | "OPERATION_STATUS_REINSTALLING";

export interface VirtualMachine {
  id: string;
  hostname?: string;
  ipv4?: string;
  ipv6?: string;
  cpu?: number;
  memory?: number;
  storage?: number;
  operationStatus?: VmOperationStatus;
  crStatus?: string;
  providerName?: string;
  regionCity?: string;
  regionCountry?: string;
  regionId?: string;
  planCode?: string;
  distro?: string;
  instantAppName?: string;
  instantAppVersion?: string;
  tags?: string[];
  hasActiveBackupSubscription?: boolean;
  firewallRulesetId?: string;
  createTime?: string;
  updateTime?: string;
}

export interface ListVirtualMachinesResponse {
  virtualMachines?: VirtualMachine[];
  totalCount?: number;
}

export function getApiConfig(): { baseUrl: string; token: string; organizationId: string } {
  const prefs = getPreferenceValues<NodeRingsPreferences>();
  return {
    baseUrl: API_BASE_URL,
    token: (prefs.apiToken ?? "").trim(),
    organizationId: (prefs.organizationId ?? "").trim(),
  };
}

export function hasApiToken(): boolean {
  const prefs = getPreferenceValues<NodeRingsPreferences>();
  return Boolean((prefs.apiToken ?? "").trim());
}

async function apiRequest<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  options?: {
    query?: Record<string, string | number | boolean | undefined>;
    body?: unknown;
    requireAuth?: boolean;
  },
): Promise<T> {
  const { baseUrl, token, organizationId } = getApiConfig();
  const requireAuth = options?.requireAuth ?? true;

  if (requireAuth && !token) {
    throw new NodeRingsApiError(
      "Configure your NodeRings API Token in Extension Preferences to use this feature.",
      401,
    );
  }

  const url = new URL(`${baseUrl}${path}`);
  if (options?.query) {
    for (const [k, v] of Object.entries(options.query)) {
      if (v !== undefined && v !== "") {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "raycast-noderings/1.0",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (organizationId) {
    headers["X-Organization-ID"] = organizationId;
  }
  if (options?.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url.toString(), {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    let message = `Request failed with HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as { message?: string; error?: string };
      if (errJson.message) {
        message = errJson.message;
      } else if (errJson.error) {
        message = errJson.error;
      }
    } catch {
      // ignore non-JSON error bodies
    }
    if (response.status === 401 || response.status === 403) {
      message = `Authentication failed (${response.status}): ${message}. Check your API Token in Extension Preferences.`;
    }
    throw new NodeRingsApiError(message, response.status);
  }

  if (response.status === 204) {
    return {} as T;
  }
  return (await response.json()) as T;
}

export async function listTldPrices(params?: {
  featuredOnly?: boolean;
  category?: TldCategory;
  page?: number;
  pageSize?: number;
}): Promise<ListTldPricesResponse> {
  return apiRequest<ListTldPricesResponse>("GET", "/v1/registrar/tlds", {
    query: {
      featuredOnly: params?.featuredOnly,
      category: params?.category && params.category !== "TLD_CATEGORY_UNSPECIFIED" ? params.category : undefined,
      page: params?.page ?? 1,
      pageSize: params?.pageSize ?? 100,
    },
    requireAuth: false,
  });
}

export async function searchDomains(query: string, includeSuggestions = true): Promise<SearchDomainsResponse> {
  return apiRequest<SearchDomainsResponse>("POST", "/v1/registrar/search", {
    body: {
      query,
      includeSuggestions,
    },
    requireAuth: true,
  });
}

export async function checkDomains(names: string[]): Promise<CheckDomainsResponse> {
  return apiRequest<CheckDomainsResponse>("POST", "/v1/registrar/check", {
    body: { names },
    requireAuth: true,
  });
}

async function listDnsZonesPage(page = 1, pageSize = 100): Promise<ListDnsZonesResponse> {
  return apiRequest<ListDnsZonesResponse>("GET", "/v1/dns/zones", {
    query: { page, pageSize },
    requireAuth: true,
  });
}

/** Fetches all DNS zones, following page/pageSize/totalCount until exhausted. */
export async function listDnsZones(pageSize = 100): Promise<ListDnsZonesResponse> {
  const zones: DnsZone[] = [];
  let page = 1;
  let totalCount: number | undefined;

  while (true) {
    const response = await listDnsZonesPage(page, pageSize);
    const batch = response.zones ?? [];
    zones.push(...batch);
    totalCount = response.totalCount ?? totalCount;
    if (batch.length === 0 || batch.length < pageSize || (totalCount !== undefined && zones.length >= totalCount)) {
      break;
    }
    page += 1;
  }

  return { zones, totalCount: totalCount ?? zones.length, page: 1, pageSize: zones.length };
}

export async function createDnsZone(name: string): Promise<{ zone?: DnsZone }> {
  return apiRequest<{ zone?: DnsZone }>("POST", "/v1/dns/zones", {
    body: { name: name.trim().toLowerCase() },
    requireAuth: true,
  });
}

export async function deleteDnsZone(id: string): Promise<void> {
  await apiRequest<Record<string, unknown>>("DELETE", `/v1/dns/zones/${encodeURIComponent(id)}`, {
    requireAuth: true,
  });
}

async function listDnsRecordsPage(zoneId: string, page = 1, pageSize = 100): Promise<ListDnsRecordsResponse> {
  return apiRequest<ListDnsRecordsResponse>("GET", `/v1/dns/zones/${encodeURIComponent(zoneId)}/records`, {
    query: { page, pageSize },
    requireAuth: true,
  });
}

/** Fetches all DNS records for a zone, following page/pageSize/totalCount until exhausted. */
export async function listDnsRecords(zoneId: string, pageSize = 100): Promise<ListDnsRecordsResponse> {
  const records: DnsRecord[] = [];
  let page = 1;
  let totalCount: number | undefined;
  let types: string[] | undefined;

  while (true) {
    const response = await listDnsRecordsPage(zoneId, page, pageSize);
    const batch = response.records ?? [];
    records.push(...batch);
    totalCount = response.totalCount ?? totalCount;
    types = response.types ?? types;
    if (batch.length === 0 || batch.length < pageSize || (totalCount !== undefined && records.length >= totalCount)) {
      break;
    }
    page += 1;
  }

  return { records, totalCount: totalCount ?? records.length, page: 1, pageSize: records.length, types };
}

export async function upsertDnsRecord(zoneId: string, record: Omit<DnsRecord, "system">): Promise<DnsRecord> {
  return apiRequest<DnsRecord>("PUT", `/v1/dns/zones/${encodeURIComponent(zoneId)}/records`, {
    body: { record },
    requireAuth: true,
  });
}

export async function deleteDnsRecord(zoneId: string, name: string, type: string): Promise<void> {
  await apiRequest<Record<string, unknown>>("DELETE", `/v1/dns/zones/${encodeURIComponent(zoneId)}/records`, {
    query: { name, type },
    requireAuth: true,
  });
}

export async function listDnsGeoRecords(zoneId: string): Promise<ListDnsGeoRecordsResponse> {
  return apiRequest<ListDnsGeoRecordsResponse>("GET", `/v1/dns/zones/${encodeURIComponent(zoneId)}/geo-records`, {
    requireAuth: true,
  });
}

export async function deleteDnsGeoRecord(zoneId: string, name: string, type: string): Promise<void> {
  await apiRequest<Record<string, unknown>>("DELETE", `/v1/dns/zones/${encodeURIComponent(zoneId)}/geo-records`, {
    query: { name, type },
    requireAuth: true,
  });
}

async function listVirtualMachinesPage(page = 1, pageSize = 100): Promise<ListVirtualMachinesResponse> {
  return apiRequest<ListVirtualMachinesResponse>("GET", "/v1/virtual-machines", {
    query: { page, pageSize },
    requireAuth: true,
  });
}

/**
 * Fetches all VPS instances. The request accepts page/pageSize and the response
 * includes totalCount, so we page until we have everything.
 */
export async function listVirtualMachines(pageSize = 100): Promise<ListVirtualMachinesResponse> {
  const virtualMachines: VirtualMachine[] = [];
  let page = 1;
  let totalCount: number | undefined;

  while (true) {
    const response = await listVirtualMachinesPage(page, pageSize);
    const batch = response.virtualMachines ?? [];
    virtualMachines.push(...batch);
    totalCount = response.totalCount ?? totalCount;
    if (
      batch.length === 0 ||
      batch.length < pageSize ||
      (totalCount !== undefined && virtualMachines.length >= totalCount)
    ) {
      break;
    }
    page += 1;
  }

  return { virtualMachines, totalCount: totalCount ?? virtualMachines.length };
}

export async function startVirtualMachine(id: string): Promise<VirtualMachine> {
  return apiRequest<VirtualMachine>("POST", `/v1/virtual-machines/${encodeURIComponent(id)}:start`, {
    body: {},
    requireAuth: true,
  });
}

export async function stopVirtualMachine(id: string): Promise<VirtualMachine> {
  return apiRequest<VirtualMachine>("POST", `/v1/virtual-machines/${encodeURIComponent(id)}:stop`, {
    body: {},
    requireAuth: true,
  });
}

export async function restartVirtualMachine(id: string): Promise<VirtualMachine> {
  return apiRequest<VirtualMachine>("POST", `/v1/virtual-machines/${encodeURIComponent(id)}:restart`, {
    body: {},
    requireAuth: true,
  });
}
