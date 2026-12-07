export type Family = 4 | 6;

export interface PrivacySignal {
  type: string;
  source: string;
  as_of: string | null;
  confidence?: string;
}

/** Shape of /api/v1/ip and /api/v1/ip/{ip}. A null field was not checked, never "no". */
export interface IpRecord {
  ip: string;
  version: 4 | 6;
  scope: string;
  network: {
    asn: number | null;
    as_name: string | null;
    as_domain: string | null;
    prefix: string | null;
    source: string;
    as_of: string | null;
  } | null;
  location: {
    country_code: string | null;
    country: string | null;
    region: string | null;
    city: string | null;
    postal: string | null;
    latitude: number | null;
    longitude: number | null;
    accuracy_radius_km: number | null;
    timezone: string | null;
    source: string;
    as_of: string | null;
  } | null;
  privacy: {
    tor: boolean | null;
    icloud_private_relay: boolean | null;
    vpn_or_datacenter: boolean | null;
    hosting: boolean | null;
    signals: PrivacySignal[];
  } | null;
  rdns: string | null;
  meta?: { attribution?: string[]; generated_at?: string };
}

export interface AsnSummary {
  asn: number;
  name: string | null;
  domain: string | null;
  country_code: string | null;
  country: string | null;
  prefix_count_v4: number | null;
  prefix_count_v6: number | null;
  prefixes_v4: string[];
  prefixes_v6: string[];
  ip_count_v4: string | null;
  ip_count_v6: string | null;
  truncated?: boolean;
  meta?: { attribution?: string[] };
}

export interface DnsAnswer {
  name: string;
  type: string;
  ttl: number;
  data: string;
}

export interface DnsResult {
  name: string;
  type: string;
  resolver: string;
  status: number;
  ad: boolean;
  answers: DnsAnswer[];
}

export interface RdapResult {
  query: string;
  url: string | null;
  rir: string | null;
  name: string | null;
  abuse: string[];
}
