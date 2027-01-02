import { formatFingerprint, GpgConfig, runGpg } from "./gpg";

export type TrustLevel = "ultimate" | "full" | "marginal" | "never" | "unknown" | "expired" | "revoked";

export type Key = {
  fingerprint: string;
  keyId: string;
  name: string;
  email?: string;
  comment?: string;
  uid: string;
  algorithm: string;
  bits: string;
  created: Date;
  expires?: Date;
  trust: TrustLevel;
  hasSecret: boolean;
  canEncrypt: boolean;
  canSign: boolean;
  isExpired: boolean;
  isRevoked: boolean;
};

const ALGORITHMS: Record<string, string> = {
  "1": "RSA",
  "2": "RSA",
  "3": "RSA",
  "16": "ElGamal",
  "17": "DSA",
  "18": "ECDH",
  "19": "ECDSA",
  "22": "EdDSA",
  "25": "X25519",
  "26": "X448",
};

const TRUST: Record<string, TrustLevel> = {
  u: "ultimate",
  f: "full",
  m: "marginal",
  n: "never",
  q: "unknown",
  "-": "unknown",
  e: "expired",
  r: "revoked",
};

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    if (!Number.isFinite(seconds)) return undefined;
    return new Date(seconds * 1000);
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : new Date(parsed);
}

function parseUid(uid: string): { name: string; email?: string; comment?: string } {
  const email = uid.match(/<([^>]+)>/)?.[1];
  const comment = uid.match(/\(([^)]+)\)/)?.[1];
  const name = uid
    .replace(/<[^>]+>/, "")
    .replace(/\([^)]+\)/, "")
    .trim();
  return { name: name || (email ?? uid), email, comment };
}

type ColonRecord = { type: string; fields: string[] };

function parseColonOutput(output: string): ColonRecord[] {
  return output
    .split("\n")
    .filter((line) => line.includes(":"))
    .map((line) => {
      const fields = line.split(":");
      return { type: fields[0], fields };
    });
}

function secretFingerprints(output: string): Set<string> {
  const fingerprints = new Set<string>();
  let inSecretKey = false;

  for (const { type, fields } of parseColonOutput(output)) {
    if (type === "sec") inSecretKey = true;
    else if (type === "fpr" && inSecretKey) {
      fingerprints.add(fields[9]);
      inSecretKey = false;
    } else if (type === "pub") inSecretKey = false;
  }

  return fingerprints;
}

/**
 * Parses `gpg --with-colons` output. Works for `--list-keys` and for
 * `--import-options show-only`, which is how remote key material is inspected
 * before it reaches the keyring.
 */
export function parseKeyListing(output: string, withSecret: Set<string> = new Set()): Key[] {
  const keys: Key[] = [];
  let current: Key | null = null;
  let primaryUid: { uid: string; validity: string } | null = null;
  let encryptionSubkey = false;

  const flush = () => {
    if (!current) return;

    if (primaryUid) {
      const parsed = parseUid(primaryUid.uid);
      current.uid = primaryUid.uid;
      current.name = parsed.name;
      current.email = parsed.email;
      current.comment = parsed.comment;
      current.trust = TRUST[primaryUid.validity] ?? "unknown";
    }

    current.canEncrypt = current.canEncrypt || encryptionSubkey;
    current.hasSecret = withSecret.has(current.fingerprint) || current.hasSecret;
    current.isExpired = current.trust === "expired" || (current.expires ? current.expires < new Date() : false);
    keys.push(current);
    current = null;
    primaryUid = null;
    encryptionSubkey = false;
  };

  for (const { type, fields } of parseColonOutput(output)) {
    if (type === "pub") {
      flush();
      current = {
        fingerprint: "",
        keyId: fields[4] ?? "",
        uid: "",
        name: "",
        algorithm: ALGORITHMS[fields[3]] ?? `Algorithm ${fields[3]}`,
        bits: fields[2] ?? "",
        created: parseDate(fields[5]) ?? new Date(),
        expires: parseDate(fields[6]),
        trust: "unknown",
        hasSecret: false,
        canEncrypt: /e/i.test(fields[11] ?? ""),
        canSign: /s/i.test(fields[11] ?? ""),
        isExpired: false,
        isRevoked: fields[1] === "r",
      };
    } else if (type === "fpr" && current && !current.fingerprint) {
      current.fingerprint = (fields[9] ?? "").toUpperCase();
    } else if (type === "uid" && current && !primaryUid) {
      primaryUid = { uid: fields[9], validity: fields[1] };
    } else if (type === "sub") {
      if (/e/i.test(fields[11] ?? "")) encryptionSubkey = true;
    }
  }
  flush();

  return keys.filter((key) => key.fingerprint);
}

/**
 * Reads the keyring once and merges public and secret views so the UI can tell
 * which keys can decrypt and which only encrypt.
 */
export async function listKeys(config: GpgConfig): Promise<Key[]> {
  const [publicOutput, secretOutput] = await Promise.all([
    runGpg(config, [
      "--with-colons",
      "--fixed-list-mode",
      "--list-keys",
      "--with-fingerprint",
      "--with-subkey-fingerprint",
    ]),
    runGpg(config, ["--with-colons", "--fixed-list-mode", "--list-secret-keys", "--with-fingerprint"]).catch(() => ""),
  ]);

  return parseKeyListing(publicOutput, secretFingerprints(secretOutput)).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

export function importKeyMaterial(config: GpgConfig, material: Buffer): Promise<string> {
  return runGpg(config, ["--import"], { input: material });
}

/** Extracts fingerprints and user ids from key material without importing it. */
export async function describeKeyMaterial(config: GpgConfig, material: Buffer): Promise<Key[]> {
  const output = await runGpg(
    config,
    ["--with-colons", "--fixed-list-mode", "--import-options", "show-only", "--import", "--with-fingerprint"],
    { input: material },
  );
  return parseKeyListing(output);
}

export function exportPublicKey(config: GpgConfig, fingerprint: string): Promise<string> {
  return runGpg(config, ["--armor", "--export", fingerprint]);
}

export function keyName(key: Key): string {
  return key.email ? `${key.name} <${key.email}>` : key.name || key.uid;
}

export function fingerprintLabel(key: Key): string {
  return formatFingerprint(key.fingerprint);
}

export function trustLabel(trust: TrustLevel): string {
  switch (trust) {
    case "ultimate":
      return "Ultimate";
    case "full":
      return "Trusted";
    case "marginal":
      return "Marginal";
    case "never":
      return "Never";
    case "expired":
      return "Expired";
    case "revoked":
      return "Revoked";
    default:
      return "Untrusted";
  }
}

export function searchKeywords(key: Key): string[] {
  return [
    key.email ?? "",
    key.keyId,
    key.fingerprint,
    formatFingerprint(key.fingerprint),
    key.algorithm,
    key.comment ?? "",
    "secret",
    "public",
  ].filter(Boolean);
}
