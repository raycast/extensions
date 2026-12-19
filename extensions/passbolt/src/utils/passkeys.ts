import { getDomain } from "tldts";
import type { PasskeyInfo, ResourceType } from "../types";

export const PASSKEY_GUIDE = "https://www.passbolt.com/docs/user/basic-features/browser/passkeys-for-websites/";

export function sameId(first: unknown, second: unknown): boolean {
  return (
    typeof first === "string" &&
    first.length > 0 &&
    typeof second === "string" &&
    first.toLowerCase() === second.toLowerCase()
  );
}

export function isPasskeyType(type?: ResourceType): boolean {
  if (!type) return false;
  if (type.slug === "v5-passkey") return true;
  let definition = type.definition;
  if (typeof definition === "string") {
    try {
      definition = JSON.parse(definition);
    } catch {
      return false;
    }
  }
  type Schema = { properties?: Record<string, unknown> };
  const schema = definition as { resource?: Schema; secret?: Schema } | undefined;
  return [schema?.resource, schema?.secret].some((section) => Object.hasOwn(section?.properties ?? {}, "passkey"));
}

// Project only the fields needed for display. Credential IDs and user handles stay out of React and search.
export function passkeyInfo(value: unknown): PasskeyInfo {
  const data = value as { rp_id?: unknown; prf_support?: unknown } | null;
  const domain = data?.rp_id;
  if (
    typeof domain !== "string" ||
    domain.length > 253 ||
    !/^(?:[a-z0-9_][a-z0-9_-]{0,62}\.)*[a-z][a-z0-9-]{0,62}$/i.test(domain) ||
    domain.split(".").some((label) => label.endsWith("-"))
  )
    return {};
  return {
    domain: domain.toLowerCase(),
    prfSupport: typeof data?.prf_support === "boolean" ? data.prf_support : undefined,
  };
}

export function vaultUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) return;
    return url;
  } catch {
    return;
  }
}

// Website suggestions are hints. Only the Passbolt browser extension sees the requested WebAuthn RP ID.
export function passkeyWebsite(uri?: string): URL | undefined {
  if (!uri || !/^https?:\/\//i.test(uri) || /[\s\\]/.test(uri)) return;
  try {
    const url = new URL(uri);
    if (url.username || url.password || url.hostname.endsWith(".")) return;
    if (url.protocol === "https:" || url.hostname === "localhost") return url;
  } catch {
    return;
  }
}

export function externalPasskeyWebsite(uri: string, vault: URL | undefined): URL | undefined {
  const site = passkeyWebsite(uri);
  return vault && site?.origin !== vault.origin ? site : undefined;
}

export function matchesPasskeyDomain(domain?: string, site?: URL): boolean {
  if (!domain || !site) return false;
  if (site.hostname === domain) return true;
  const options = { allowPrivateDomains: true };
  const registrable = getDomain(domain, options);
  return !!registrable && site.hostname.endsWith(`.${domain}`) && getDomain(site.hostname, options) === registrable;
}

export interface PasskeyEdit {
  name: string;
  description: string;
  uris: string[];
}

export function validatePasskeyEdit(edit: PasskeyEdit, domain: string, vault: URL | undefined) {
  if (edit.name.length > 255 || edit.description.length > 10000)
    throw new Error("Use at most 255 characters for the name and 10,000 for the description.");
  if (
    edit.uris.length > 32 ||
    edit.uris.some((uri) => uri.length > 1024 || !matchesPasskeyDomain(domain, externalPasskeyWebsite(uri, vault)))
  )
    throw new Error(
      "Use up to 32 secure URLs for the passkey domain, each up to 1,024 characters. Exclude your Passbolt site.",
    );
}
