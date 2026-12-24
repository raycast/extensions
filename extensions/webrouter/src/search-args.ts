export function normalizeDomain(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const { hostname } = new URL(candidate);
    const normalized = hostname.replace(/\.+$/, "").toLowerCase();
    if (!normalized || normalized.startsWith("-")) return undefined;
    return normalized;
  } catch {
    return undefined;
  }
}

export function parseDomains(input?: string): string[] {
  if (!input) return [];
  const seen = new Set<string>();
  for (const part of input.split(/[\s,]+/)) {
    const domain = normalizeDomain(part);
    if (domain) seen.add(domain);
  }
  return [...seen];
}

export function buildSearchArgs(query: string, limit: number, domainInput?: string): string[] {
  const args = ["search", query, "-n", String(limit)];
  for (const domain of parseDomains(domainInput)) {
    args.push("--include-domain", domain);
  }
  return args;
}
