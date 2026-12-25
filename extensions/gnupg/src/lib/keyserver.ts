import { createHash } from "node:crypto";
import { GpgConfig } from "./gpg";
import { describeKeyMaterial, Key } from "./keys";

export type KeySource = "keys.openpgp.org" | "ProtonMail" | "Web Key Directory" | "keyserver.ubuntu.com";

export type FoundKey = {
  key: Key;
  sources: KeySource[];
  /** Raw OpenPGP material, ready for `gpg --import`. */
  material: Buffer;
};

export type LookupProblem = {
  source: KeySource;
  message: string;
};

export type LookupResult = {
  keys: FoundKey[];
  problems: LookupProblem[];
};

const TIMEOUT_MS = 8_000;
const HAGRID = "https://keys.openpgp.org";
const PROTON = "https://api.protonmail.ch";
const UBUNTU = "https://keyserver.ubuntu.com";

function isEmail(query: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query.trim());
}

function normalizeFingerprint(query: string): string {
  return query.replace(/^0x/i, "").replace(/\s+/g, "").toUpperCase();
}

async function fetchKeyMaterial(url: string): Promise<Buffer | null> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      Accept: "application/pgp-keys, application/octet-stream, */*",
      "User-Agent": "Raycast-GnuPG",
    },
  });

  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const material = Buffer.from(await response.arrayBuffer());
  return material.length ? material : null;
}

/** Hagrid: verified keys, lookup by exact email or fingerprint. No name search. */
async function lookupOpenPgpOrg(query: string): Promise<Buffer | null> {
  if (isEmail(query)) {
    return fetchKeyMaterial(`${HAGRID}/vks/v1/by-email/${encodeURIComponent(query.trim())}`);
  }

  const fingerprint = normalizeFingerprint(query);
  if (!/^[0-9A-F]{40,64}$/.test(fingerprint)) return null;
  return fetchKeyMaterial(`${HAGRID}/vks/v1/by-fingerprint/${fingerprint}`);
}

/** Proton publishes the keys of its own users through a PKS endpoint. */
async function lookupProton(query: string): Promise<Buffer | null> {
  if (!isEmail(query)) return null;
  return fetchKeyMaterial(`${PROTON}/pks/lookup?op=get&search=${encodeURIComponent(query.trim())}`);
}

/**
 * Fetches one key from a WKD directory. The advanced layout proves the domain
 * opted in by serving a policy file; the direct layout publishes the key
 * without one, so it is requested without that check.
 */
async function fetchFromWkd(
  base: string,
  hash: string,
  localPart: string,
  requirePolicy: boolean,
): Promise<Buffer | null> {
  if (requirePolicy) {
    const policy = await fetch(`${base}/policy`, { signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
    if (!policy?.ok) return null;
  }

  return fetchKeyMaterial(`${base}/hu/${hash}?l=${encodeURIComponent(localPart)}`);
}

/**
 * Web Key Directory: the domain publishes the key itself, which is the most
 * trustworthy lookup available without a keyserver. The advanced method is
 * tried first and the direct method is the fallback for domains that do not
 * serve a policy file.
 */
async function lookupWkd(query: string): Promise<Buffer | null> {
  if (!isEmail(query)) return null;

  const [localPart, domain] = query.trim().toLowerCase().split("@");
  if (!localPart || !domain) return null;

  const hash = zbase32(sha1(localPart));
  const advanced = await fetchFromWkd(
    `https://openpgpkey.${domain}/.well-known/openpgpkey/${domain}`,
    hash,
    localPart,
    true,
  );
  if (advanced) return advanced;

  return fetchFromWkd(`https://${domain}/.well-known/openpgpkey`, hash, localPart, false);
}

/** Community keyserver: supports substring search by name, but is often down. */
async function lookupUbuntu(query: string): Promise<Buffer | null> {
  return fetchKeyMaterial(`${UBUNTU}/pks/lookup?op=get&search=${encodeURIComponent(query.trim())}`);
}

function sha1(value: string): Buffer {
  return createHash("sha1").update(value).digest();
}

/** z-base-32, the encoding WKD uses for the local part hash. */
export function zbase32(buffer: Buffer): string {
  const alphabet = "ybndrfg8ejkmcpqxot1uwisza345h769";
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

/**
 * Queries every source that supports the query shape, inspects the returned
 * material with gpg and merges duplicates by fingerprint.
 */
export async function findPublicKeys(
  config: GpgConfig,
  query: string,
  { communityServer = false }: { communityServer?: boolean } = {},
): Promise<LookupResult> {
  const sources: Array<{ source: KeySource; lookup: () => Promise<Buffer | null> }> = [
    { source: "keys.openpgp.org", lookup: () => lookupOpenPgpOrg(query) },
    { source: "Web Key Directory", lookup: () => lookupWkd(query) },
    { source: "ProtonMail", lookup: () => lookupProton(query) },
  ];

  if (communityServer) {
    sources.push({ source: "keyserver.ubuntu.com", lookup: () => lookupUbuntu(query) });
  }

  const results = await Promise.all(
    sources.map(async ({ source, lookup }) => {
      try {
        const material = await lookup();
        if (!material) return { source, material: null, keys: [] as Key[] };
        const keys = await describeKeyMaterial(config, material);
        return { source, material, keys };
      } catch (error) {
        return {
          source,
          material: null,
          keys: [] as Key[],
          problem: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );

  const byFingerprint = new Map<string, FoundKey>();
  const problems: LookupProblem[] = [];

  for (const result of results) {
    if (result.problem) {
      problems.push({ source: result.source, message: result.problem });
      continue;
    }

    for (const key of result.keys) {
      const existing = byFingerprint.get(key.fingerprint);
      if (existing) {
        if (!existing.sources.includes(result.source)) existing.sources.push(result.source);
      } else if (result.material) {
        byFingerprint.set(key.fingerprint, { key, sources: [result.source], material: result.material });
      }
    }
  }

  return { keys: [...byFingerprint.values()], problems };
}

export function keyserverUrl(source: KeySource, fingerprint: string): string | undefined {
  switch (source) {
    case "keys.openpgp.org":
      return `${HAGRID}/search?q=${fingerprint}`;
    case "keyserver.ubuntu.com":
      return `${UBUNTU}/pks/lookup?op=vindex&search=0x${fingerprint}`;
    default:
      return undefined;
  }
}
