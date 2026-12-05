import { isIP } from "net";
import { SmbServer } from "./types";

function isIpLiteral(host: string): boolean {
  return isIP(host.trim()) !== 0;
}

/** Strip Bonjour/DNS suffixes down to a comparable hostname form. */
export function normalizeMountHost(host: string): string {
  let h = host.trim().toLowerCase().replace(/\.$/, "");
  h = h.replace(/\._smb\._tcp\.local$/, "");
  h = h.replace(/\.local$/, "");
  return h;
}

/** First DNS label (raw IPs returned as-is). */
export function hostBase(host: string): string {
  if (isIpLiteral(host)) return host.trim().toLowerCase();
  const h = normalizeMountHost(host);
  return h.split(".")[0] || "";
}

/** True if mount hostHint refers to the same NAS as one of the candidates. */
export function hostMatchesHint(hostHint: string, candidates: string[]): boolean {
  if (!hostHint) return false;
  const hint = normalizeMountHost(hostHint);
  return candidates.some((c) => {
    const cand = normalizeMountHost(c);
    return Boolean(cand && hint === cand);
  });
}

export function serverIdentityMatch(
  a: { id?: string; label: string; host: string },
  b: { id?: string; label: string; host: string },
): boolean {
  if (a.id && b.id && a.id === b.id) return true;
  const hostA = normalizeMountHost(a.host);
  const hostB = normalizeMountHost(b.host);
  if (hostA && hostA === hostB) return true;
  return false;
}

export function findMatchingServer<T extends { id?: string; label: string; host: string }>(
  needle: { id?: string; label: string; host: string },
  haystack: T[],
): T | undefined {
  return haystack.find((s) => serverIdentityMatch(needle, s));
}

/**
 * Merge wizard results into saved config.
 * - Upserts selected servers by id
 * - Drops ids in removedConfiguredIds
 * - Keeps other configured servers untouched
 */
export function mergeServersIntoConfig(
  existing: SmbServer[],
  selected: SmbServer[],
  removedConfiguredIds: string[],
): SmbServer[] {
  const removed = new Set(removedConfiguredIds);
  const byId = new Map<string, SmbServer>();

  for (const s of existing) {
    if (!removed.has(s.id)) byId.set(s.id, s);
  }

  for (const sel of selected) {
    const prev = byId.get(sel.id);
    if (prev) {
      byId.set(sel.id, {
        ...prev,
        ...sel,
        username: sel.username || prev.username,
        altHosts: sel.altHosts,
        shares: sel.shares?.length ? sel.shares : prev.shares,
      });
    } else {
      byId.set(sel.id, sel);
    }
  }

  const ordered: SmbServer[] = [];
  const seen = new Set<string>();
  for (const s of existing) {
    const next = byId.get(s.id);
    if (next && !seen.has(next.id)) {
      ordered.push(next);
      seen.add(next.id);
    }
  }
  for (const sel of selected) {
    if (!seen.has(sel.id)) {
      const next = byId.get(sel.id);
      if (next) {
        ordered.push(next);
        seen.add(next.id);
      }
    }
  }
  return ordered;
}
