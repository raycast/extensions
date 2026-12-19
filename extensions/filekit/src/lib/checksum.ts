import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";

export const ALGORITHMS = ["md5", "sha1", "sha256", "sha512"] as const;
export type Algorithm = (typeof ALGORITHMS)[number];

export const ALGORITHM_LABELS: Record<Algorithm, string> = {
  md5: "MD5",
  sha1: "SHA-1",
  sha256: "SHA-256",
  sha512: "SHA-512",
};
const HEX_LENGTH: Record<Algorithm, number> = { md5: 32, sha1: 40, sha256: 64, sha512: 128 };

export type Digests = Record<Algorithm, string>;

/** Hashes a file with every algorithm in one read. */
export async function hashAll(path: string, signal?: AbortSignal): Promise<Digests> {
  const hashes = ALGORITHMS.map((a) => createHash(a));
  for await (const chunk of createReadStream(path, { signal })) {
    for (const h of hashes) {
      h.update(chunk as Buffer);
    }
  }
  return Object.fromEntries(ALGORITHMS.map((a, i) => [a, hashes[i].digest("hex")])) as Digests;
}

/** Pulls a hex checksum out of text such as "SHA256 (file) = abc…" or "abc…  file". */
export function extractChecksum(text: string): string | undefined {
  const match = /\b([a-fA-F0-9]{32}|[a-fA-F0-9]{40}|[a-fA-F0-9]{64}|[a-fA-F0-9]{128})\b/.exec(text.trim());
  return match?.[1].toLowerCase();
}

export type ChecksumMatch =
  { kind: "match"; algorithm: Algorithm } | { kind: "mismatch"; algorithm: Algorithm } | { kind: "none" };

/** Compares an expected checksum with the computed digests, choosing the algorithm by length. */
export function compareChecksum(expected: string | undefined, digests: Digests): ChecksumMatch {
  if (!expected) {
    return { kind: "none" };
  }
  const algorithm = ALGORITHMS.find((a) => HEX_LENGTH[a] === expected.length);
  if (!algorithm) {
    return { kind: "none" };
  }
  return digests[algorithm] === expected.toLowerCase() ? { kind: "match", algorithm } : { kind: "mismatch", algorithm };
}
