import { createHash } from "node:crypto";
import { Profile } from "./types";

interface VerifiedEntry {
  fingerprint: string;
  verifiedAt: number;
}

export const CONNECTION_CACHE_TTL_MS = 30_000;

const verifiedConnections = new Map<string, VerifiedEntry>();

function credentialFingerprint(profile: Profile): string {
  return createHash("sha256")
    .update([profile.url, profile.database, profile.login, profile.apiKey].join("\u0000"))
    .digest("hex");
}

function pruneExpired(now: number): void {
  for (const [profileId, entry] of verifiedConnections) {
    if (now - entry.verifiedAt >= CONNECTION_CACHE_TTL_MS) {
      verifiedConnections.delete(profileId);
    }
  }
}

export function isConnectionVerified(profile: Profile, now = Date.now()): boolean {
  pruneExpired(now);
  const entry = verifiedConnections.get(profile.id);
  if (!entry) {
    return false;
  }
  return entry.fingerprint === credentialFingerprint(profile) && now - entry.verifiedAt < CONNECTION_CACHE_TTL_MS;
}

export function markConnectionVerified(profile: Profile, now = Date.now()): void {
  pruneExpired(now);
  verifiedConnections.set(profile.id, {
    fingerprint: credentialFingerprint(profile),
    verifiedAt: now,
  });
}

export function invalidateConnectionVerification(profileId: string): void {
  verifiedConnections.delete(profileId);
}

export function clearConnectionVerificationCache(): void {
  verifiedConnections.clear();
}

export function connectionCacheKeys(): string[] {
  return [...verifiedConnections.keys()];
}
