// Part of the response of https://whatismyiper.com/api/v1/ip/{ip}.
// In privacy, null means the list was not checked, never "not listed".
export interface WhatIsMyIPerResponse {
  ip?: string;
  scope?: string;
  network?: { asn?: number | null; as_name?: string | null } | null;
  location?: { country_code?: string | null; country?: string | null; city?: string | null } | null;
  privacy?: {
    tor?: boolean | null;
    icloud_private_relay?: boolean | null;
    vpn_or_datacenter?: boolean | null;
  } | null;
}

export interface PrivacyList {
  title: string;
  value: string;
}
