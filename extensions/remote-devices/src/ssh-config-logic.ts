import { normalizeHost, normalizePort, normalizeSshDestination, normalizeUsername } from "./protocols";

export type SshConfigHost = {
  alias: string;
  host: string;
  port?: number;
  username?: string;
};

type MutableEntry = {
  alias: string;
  hostName?: string;
  port?: number;
  username?: string;
};

function stripComment(line: string): string {
  const hashIndex = line.indexOf("#");
  return hashIndex === -1 ? line : line.slice(0, hashIndex);
}

function splitDirective(line: string): { key: string; value: string } | undefined {
  const trimmed = line.trim();
  if (!trimmed) return undefined;

  const match = trimmed.match(/^([A-Za-z][A-Za-z0-9]*)(?:\s*=\s*|\s+)(.+)$/);
  if (!match) return undefined;

  const key = match[1].toLowerCase();
  let value = match[2].trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value ? { key, value } : undefined;
}

export function parseSshConfig(content: string): SshConfigHost[] {
  const entries = new Map<string, MutableEntry>();
  let currentAliases: string[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const cleaned = stripComment(rawLine);
    const directive = splitDirective(cleaned);
    if (!directive) continue;

    if (directive.key === "host") {
      const patterns = directive.value
        .split(/\s+/)
        .map((item) => item.trim())
        .filter(Boolean);
      currentAliases = patterns.filter((alias) => normalizeSshDestination(alias) !== undefined);
      for (const alias of currentAliases) {
        if (!entries.has(alias)) {
          entries.set(alias, { alias });
        }
      }
      continue;
    }

    if (directive.key === "match") {
      currentAliases = [];
      continue;
    }

    if (currentAliases.length === 0) continue;

    if (directive.key === "hostname") {
      const rawHost =
        directive.value.startsWith("[") && directive.value.endsWith("]")
          ? directive.value.slice(1, -1)
          : directive.value;
      const normalized = normalizeHost(rawHost);
      if (!normalized) continue;
      for (const alias of currentAliases) {
        const entry = entries.get(alias);
        if (entry && entry.hostName === undefined) {
          entry.hostName = normalized;
        }
      }
    } else if (directive.key === "user") {
      const normalized = normalizeUsername(directive.value);
      if (!normalized) continue;
      for (const alias of currentAliases) {
        const entry = entries.get(alias);
        if (entry && entry.username === undefined) {
          entry.username = normalized;
        }
      }
    } else if (directive.key === "port") {
      const normalized = normalizePort(directive.value);
      if (!normalized) continue;
      for (const alias of currentAliases) {
        const entry = entries.get(alias);
        if (entry && entry.port === undefined) {
          entry.port = normalized;
        }
      }
    }
  }

  const hosts: SshConfigHost[] = [];
  for (const entry of entries.values()) {
    const resolvedHost = entry.hostName ?? normalizeHost(entry.alias);
    if (!resolvedHost) continue;
    hosts.push({
      alias: entry.alias,
      host: resolvedHost,
      ...(entry.port ? { port: entry.port } : {}),
      ...(entry.username ? { username: entry.username } : {}),
    });
  }

  return hosts.sort((a, b) => a.alias.localeCompare(b.alias));
}

export function findSshConfigHost(hosts: SshConfigHost[], query: string | undefined): SshConfigHost | undefined {
  const needle = query?.trim().toLowerCase();
  if (!needle) return undefined;
  return (
    hosts.find((entry) => entry.alias.toLowerCase() === needle) ??
    hosts.find((entry) => entry.host.toLowerCase() === needle)
  );
}
