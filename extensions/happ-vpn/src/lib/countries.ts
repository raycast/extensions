import { LocalStorage } from "@raycast/api";
import http from "node:http";
import https from "node:https";
import {
  COUNTRY_DICTIONARY,
  detectFlagForName,
  hasCyrillic,
  normalizeServerNameToEnglish,
  stripFlagEmoji,
  toRussianSearchAlias,
} from "./country-names";
import { getHappPreferences, HappActiveServer, HappStatus, HappSubscriptionMeta } from "./happ";

export interface CountryServerEntry {
  id: string;
  /** Raw server name as stored in Happ (used for exact matching in Happ). */
  name: string;
  /** Normalized English display name. */
  nameEn: string;
  /** Russian search alias for bilingual search and Cyrillic subscription matching. */
  nameRu: string;
  flag: string;
  host?: string | null;
  port?: number | null;
  protocol?: string | null;
  serverId?: number | null;
  subscriptionId?: number | null;
  subscriptionTitle?: string | null;
  groupKey?: string | null;
  guid?: string | null;
  source: "active" | "discovered" | "subscription" | "custom" | "preset";
}

export interface SubscriptionGroup {
  key: string;
  subscriptionId: number | null;
  title: string;
  expectedCount: number | null;
  isProviderLocked: boolean;
  servers: CountryServerEntry[];
}

const DISCOVERED_STORAGE_KEY = "happ-discovered-servers-v2";
const CUSTOM_COUNTRIES_KEY = "happ-custom-countries-v2";
const SUB_URL_CACHE_PREFIX = "happ-sub-url-cache-v2:";
const SUB_CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedSubFetch {
  fetchedAt: number;
  isLocked: boolean;
  servers: CountryServerEntry[];
}

export function getCountryFlag(name: string): string {
  return detectFlagForName(name);
}

export function stripLeadingFlag(name: string): string {
  return stripFlagEmoji(name);
}

export function withLocalizedNames(
  entry: Omit<CountryServerEntry, "nameEn" | "nameRu"> & Partial<Pick<CountryServerEntry, "nameEn" | "nameRu">>,
): CountryServerEntry {
  const nameEn = entry.nameEn || normalizeServerNameToEnglish(entry.name);
  const nameRu = entry.nameRu || toRussianSearchAlias(entry.name);
  return {
    ...entry,
    nameEn,
    nameRu,
  };
}

export function getEntryDisplayName(entry: CountryServerEntry): string {
  return entry.nameEn || normalizeServerNameToEnglish(entry.name);
}

/**
 * Resolves the primary and fallback match strings to send to Happ when connecting to an entry
 * inside a target subscription (handles Cyrillic-named subscriptions seamlessly).
 */
export function resolveHappMatchNames(
  entry: CountryServerEntry,
  targetGroup?: SubscriptionGroup,
): { primaryName: string; fallbackName: string | null } {
  if (entry.source !== "preset") {
    const alt = entry.name === entry.nameRu ? entry.nameEn : entry.nameRu;
    return {
      primaryName: entry.name,
      fallbackName: alt !== entry.name ? alt : null,
    };
  }

  const groupUsesCyrillic = Boolean(targetGroup?.servers.some((s) => hasCyrillic(s.name)));
  if (groupUsesCyrillic) {
    return { primaryName: entry.nameRu, fallbackName: entry.nameEn };
  }
  return { primaryName: entry.nameEn, fallbackName: entry.nameRu };
}

async function getStoredServers(storageKey: string): Promise<CountryServerEntry[]> {
  const raw = await LocalStorage.getItem<string>(storageKey);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((item) => withLocalizedNames(item as CountryServerEntry)) : [];
  } catch {
    return [];
  }
}

export async function recordDiscoveredServer(
  server: HappActiveServer | null,
  subscriptions?: HappSubscriptionMeta[],
): Promise<void> {
  if (!server || !server.name) {
    return;
  }
  const list = await getStoredServers(DISCOVERED_STORAGE_KEY);
  const cleanName = stripLeadingFlag(server.name) || server.name;
  const subTitle = subscriptions?.find((s) => s.id === server.subscriptionId)?.title ?? null;
  const groupKey = server.subscriptionId !== null ? `sub:${server.subscriptionId}` : null;

  const entry = withLocalizedNames({
    id: `discovered:${server.subscriptionId ?? "0"}:${cleanName.toLowerCase()}:${server.host ?? ""}`,
    name: cleanName,
    flag: getCountryFlag(server.name),
    host: server.host,
    port: server.port,
    serverId: server.serverId,
    subscriptionId: server.subscriptionId,
    subscriptionTitle: subTitle,
    groupKey,
    guid: server.guid,
    source: "discovered",
  });

  const filtered = list.filter((item) => {
    const sameGroup =
      (item.groupKey ?? null) === groupKey && (item.subscriptionId ?? null) === (server.subscriptionId ?? null);
    if (!sameGroup) return true;
    if (server.host && item.host && item.host.toLowerCase() === server.host.toLowerCase()) return false;
    return (
      item.nameEn.toLowerCase() !== entry.nameEn.toLowerCase() && item.name.toLowerCase() !== cleanName.toLowerCase()
    );
  });
  filtered.unshift(entry);
  await LocalStorage.setItem(DISCOVERED_STORAGE_KEY, JSON.stringify(filtered.slice(0, 100)));
}

export async function addCustomCountryServer(input: {
  name: string;
  host?: string;
  port?: number;
  subscriptionId?: number | null;
  subscriptionTitle?: string | null;
  groupKey?: string | null;
}): Promise<void> {
  const cleanName = stripLeadingFlag(input.name.trim());
  if (!cleanName) {
    return;
  }
  const list = await getStoredServers(CUSTOM_COUNTRIES_KEY);
  const groupScope = input.groupKey ?? String(input.subscriptionId ?? "any");
  const entry = withLocalizedNames({
    id: `custom:${groupScope}:${cleanName.toLowerCase()}:${input.host ?? ""}`,
    name: cleanName,
    flag: getCountryFlag(input.name),
    host: input.host?.trim() || null,
    port: input.port || null,
    subscriptionId: input.subscriptionId ?? null,
    subscriptionTitle: input.subscriptionTitle ?? null,
    groupKey: input.groupKey ?? null,
    source: "custom",
  });
  const filtered = list.filter(
    (item) =>
      !(
        (item.groupKey ?? null) === (entry.groupKey ?? null) &&
        (item.subscriptionId ?? null) === (entry.subscriptionId ?? null) &&
        (item.name.toLowerCase() === cleanName.toLowerCase() ||
          item.nameEn.toLowerCase() === entry.nameEn.toLowerCase())
      ),
  );
  filtered.unshift(entry);
  await LocalStorage.setItem(CUSTOM_COUNTRIES_KEY, JSON.stringify(filtered));
}

export async function importServersFromClipboardText(
  rawText: string,
  subscriptionId: number | null,
  subscriptionTitle: string | null,
  groupKey: string | null = null,
): Promise<number> {
  const parsed = parseSubscriptionPayload(rawText, subscriptionId, subscriptionTitle, groupKey);
  if (parsed.sites.length === 0) {
    return 0;
  }
  const list = await getStoredServers(CUSTOM_COUNTRIES_KEY);
  const merged = [...list];
  const groupScope = groupKey ?? String(subscriptionId ?? "any");

  for (const item of parsed.sites) {
    const customItem = withLocalizedNames({
      ...item,
      id: `custom:${groupScope}:${item.name.toLowerCase()}:${item.host ?? ""}`,
      subscriptionId,
      subscriptionTitle,
      groupKey,
      source: "custom",
    });
    const existingIdx = merged.findIndex(
      (x) =>
        (x.groupKey ?? null) === groupKey &&
        (x.subscriptionId ?? null) === subscriptionId &&
        (x.name.toLowerCase() === customItem.name.toLowerCase() ||
          x.nameEn.toLowerCase() === customItem.nameEn.toLowerCase() ||
          (Boolean(customItem.host) && x.host?.toLowerCase() === customItem.host?.toLowerCase())),
    );
    if (existingIdx >= 0) {
      merged[existingIdx] = customItem;
    } else {
      merged.push(customItem);
    }
  }
  await LocalStorage.setItem(CUSTOM_COUNTRIES_KEY, JSON.stringify(merged));
  return parsed.sites.length;
}

export async function removeSavedCountryServer(entry: CountryServerEntry): Promise<void> {
  for (const storageKey of [DISCOVERED_STORAGE_KEY, CUSTOM_COUNTRIES_KEY]) {
    const list = await getStoredServers(storageKey);
    const next = list.filter(
      (item) =>
        !(
          item.id === entry.id ||
          ((item.groupKey ?? null) === (entry.groupKey ?? null) &&
            (item.subscriptionId ?? null) === (entry.subscriptionId ?? null) &&
            (item.name.toLowerCase() === entry.name.toLowerCase() ||
              item.nameEn.toLowerCase() === entry.nameEn.toLowerCase()))
        ),
    );
    await LocalStorage.setItem(storageKey, JSON.stringify(next));
  }
}

function fetchUrlText(urlStr: string, timeoutMs = 6500): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = urlStr.startsWith("https://") ? https : http;
    const req = client.get(urlStr, { timeout: timeoutMs }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        fetchUrlText(res.headers.location, timeoutMs).then(resolve, reject);
        return;
      }
      if (!res.statusCode || res.statusCode >= 400) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode ?? "error"}`));
        return;
      }
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("timeout", () => {
      req.destroy(new Error("Subscription fetch timed out"));
    });
    req.on("error", reject);
  });
}

function isPlaceholderOrLockedMessage(name: string, host?: string | null): boolean {
  const lower = name.toLowerCase();
  if (
    lower.includes("не поддерживается") ||
    lower.includes("установите happ") ||
    lower.includes("поддержка:") ||
    lower.includes("наш бот") ||
    lower.includes("unsupported")
  ) {
    return true;
  }
  if (!host || host === "0.0.0.0" || host === "127.0.0.1" || host === "localhost") {
    return true;
  }
  return false;
}

export function parseSubscriptionPayload(
  raw: string,
  subscriptionId: number | null = null,
  subscriptionTitle: string | null = null,
  groupKey: string | null = null,
): { sites: CountryServerEntry[]; isLocked: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { sites: [], isLocked: false };
  const scope = groupKey ?? String(subscriptionId ?? "ext");

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsedJson = JSON.parse(trimmed);
      const arr = (Array.isArray(parsedJson) ? parsedJson : [parsedJson]) as Array<Record<string, unknown>>;
      const entries: CountryServerEntry[] = [];
      let sawLocked = false;
      for (const item of arr) {
        const rawName = String(item.remarks ?? item.ps ?? item.tag ?? "").trim();
        const outbounds = Array.isArray(item.outbounds) ? (item.outbounds as Array<Record<string, unknown>>) : [];
        let host: string | null = null;
        let port: number | null = null;
        let protocol: string | null = null;
        for (const ob of outbounds) {
          const proto = String(ob.protocol ?? "");
          if (["vless", "vmess", "trojan", "shadowsocks", "socks", "hysteria2"].includes(proto)) {
            protocol = proto.toUpperCase();
            const settings = (ob.settings ?? {}) as Record<string, unknown>;
            const vnext = Array.isArray(settings.vnext) ? (settings.vnext as Array<Record<string, unknown>>) : [];
            const servers = Array.isArray(settings.servers) ? (settings.servers as Array<Record<string, unknown>>) : [];
            const first = vnext[0] ?? servers[0];
            if (first) {
              host = first.address ? String(first.address) : null;
              port = typeof first.port === "number" ? first.port : Number(first.port) || null;
            }
            break;
          }
        }
        if (rawName && isPlaceholderOrLockedMessage(rawName, host)) {
          sawLocked = true;
          continue;
        }
        if (rawName && host) {
          const cleanName = stripLeadingFlag(rawName) || rawName;
          entries.push(
            withLocalizedNames({
              id: `sub:${scope}:${cleanName.toLowerCase()}:${host}:${port ?? 443}`,
              name: cleanName,
              flag: getCountryFlag(rawName),
              host,
              port: port ?? 443,
              protocol,
              subscriptionId,
              subscriptionTitle,
              groupKey,
              source: "subscription",
            }),
          );
        }
      }
      return { sites: entries, isLocked: sawLocked && entries.length === 0 };
    } catch {
      // Fall through to URI parser
    }
  }

  let decoded = trimmed;
  if (!trimmed.includes("://")) {
    try {
      decoded = Buffer.from(trimmed, "base64").toString("utf8");
    } catch {
      decoded = trimmed;
    }
  }

  const results: CountryServerEntry[] = [];
  let sawLocked = false;
  for (const line of decoded.split(/\r?\n/)) {
    const uri = line.trim();
    if (!uri.includes("://")) continue;
    const scheme = uri.split("://", 1)[0].toLowerCase();

    if (scheme === "vmess") {
      try {
        const b64 = uri.slice("vmess://".length).split("#", 1)[0];
        const obj = JSON.parse(Buffer.from(b64, "base64").toString("utf8")) as Record<string, unknown>;
        const rawName = String(obj.ps ?? "").trim();
        const host = obj.add ? String(obj.add) : null;
        const port = obj.port ? Number(obj.port) : 443;
        if (rawName && isPlaceholderOrLockedMessage(rawName, host)) {
          sawLocked = true;
          continue;
        }
        if (rawName && host) {
          const cleanName = stripLeadingFlag(rawName) || rawName;
          results.push(
            withLocalizedNames({
              id: `sub:${scope}:${cleanName.toLowerCase()}:${host}:${port}`,
              name: cleanName,
              flag: getCountryFlag(rawName),
              host,
              port,
              protocol: "VMESS",
              subscriptionId,
              subscriptionTitle,
              groupKey,
              source: "subscription",
            }),
          );
        }
      } catch {
        // Ignore malformed vmess URI
      }
      continue;
    }

    if (["vless", "trojan", "ss", "hy2", "hysteria2", "socks"].includes(scheme)) {
      try {
        const parsed = new URL(uri);
        const rawName = decodeURIComponent(parsed.hash.replace(/^#/, "")).trim();
        const host = parsed.hostname || null;
        const port = parsed.port ? Number(parsed.port) : 443;
        if (rawName && isPlaceholderOrLockedMessage(rawName, host)) {
          sawLocked = true;
          continue;
        }
        if (rawName && host) {
          const cleanName = stripLeadingFlag(rawName) || rawName;
          results.push(
            withLocalizedNames({
              id: `sub:${scope}:${cleanName.toLowerCase()}:${host}:${port}`,
              name: cleanName,
              flag: getCountryFlag(rawName),
              host,
              port,
              protocol: scheme.toUpperCase(),
              subscriptionId,
              subscriptionTitle,
              groupKey,
              source: "subscription",
            }),
          );
        }
      } catch {
        // Ignore malformed URI
      }
    }
  }
  return { sites: results, isLocked: sawLocked && results.length === 0 };
}

/**
 * Fetches and caches a subscription URL using an isolated per-URL LocalStorage key
 * so parallel refreshes never overwrite one another's cache entries.
 */
async function fetchSubscriptionCached(
  urlStr: string,
  groupKey: string,
  subscriptionId: number | null,
  subscriptionTitle: string | null,
  forceRefresh = false,
): Promise<{ servers: CountryServerEntry[]; isLocked: boolean }> {
  const storageKey = `${SUB_URL_CACHE_PREFIX}${urlStr}`;
  const rawCached = await LocalStorage.getItem<string>(storageKey);
  let cached: CachedSubFetch | null = null;
  if (rawCached) {
    try {
      cached = JSON.parse(rawCached) as CachedSubFetch;
    } catch {
      cached = null;
    }
  }

  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < SUB_CACHE_TTL_MS) {
    return {
      servers: cached.servers.map((s) => withLocalizedNames({ ...s, subscriptionId, subscriptionTitle, groupKey })),
      isLocked: cached.isLocked,
    };
  }

  try {
    const body = await fetchUrlText(urlStr);
    const parsed = parseSubscriptionPayload(body, subscriptionId, subscriptionTitle, groupKey);
    const nextCache: CachedSubFetch = {
      fetchedAt: Date.now(),
      isLocked: parsed.isLocked,
      servers: parsed.sites,
    };
    await LocalStorage.setItem(storageKey, JSON.stringify(nextCache));
    return { servers: parsed.sites, isLocked: parsed.isLocked };
  } catch (error) {
    if (forceRefresh) {
      throw error;
    }
    if (cached) {
      return {
        servers: cached.servers.map((s) => withLocalizedNames({ ...s, subscriptionId, subscriptionTitle, groupKey })),
        isLocked: cached.isLocked,
      };
    }
    return { servers: [], isLocked: false };
  }
}

export async function loadSubscriptionCatalog(
  status: HappStatus,
  options?: { forceRefresh?: boolean },
): Promise<{
  groups: SubscriptionGroup[];
  allServers: CountryServerEntry[];
  presetCountries: CountryServerEntry[];
}> {
  const forceRefresh = Boolean(options?.forceRefresh);
  if (status.activeServer?.name) {
    await recordDiscoveredServer(status.activeServer, status.subscriptions);
  }

  const [discovered, custom] = await Promise.all([
    getStoredServers(DISCOVERED_STORAGE_KEY),
    getStoredServers(CUSTOM_COUNTRIES_KEY),
  ]);

  const groupsMap = new Map<string, SubscriptionGroup>();

  const happSubResults = await Promise.all(
    status.subscriptions.map(async (sub) => {
      const key = `sub:${sub.id}`;
      let fetchedServers: CountryServerEntry[] = [];
      let isLocked = false;
      if (sub.url) {
        const res = await fetchSubscriptionCached(sub.url, key, sub.id, sub.title, forceRefresh);
        fetchedServers = res.servers;
        isLocked = res.isLocked;
      }
      return {
        key,
        group: {
          key,
          subscriptionId: sub.id,
          title: sub.title,
          expectedCount: sub.serverCount,
          isProviderLocked: isLocked,
          servers: [...fetchedServers],
        } satisfies SubscriptionGroup,
      };
    }),
  );

  for (const { key, group } of happSubResults) {
    groupsMap.set(key, group);
  }

  const { subscriptionUrl } = getHappPreferences();
  if (subscriptionUrl?.trim()) {
    const parts = subscriptionUrl
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const prefSpecs: Array<{ key: string; label: string; url: string }> = [];
    let idx = 1;
    for (const part of parts) {
      const eqMatch = part.match(/^([^=]+)=(https?:\/\/.+)$/);
      const label = eqMatch ? eqMatch[1].trim() : `Custom Subscription ${idx}`;
      const url = eqMatch ? eqMatch[2].trim() : part;
      idx++;
      if (!url.startsWith("http://") && !url.startsWith("https://")) continue;
      const alreadyInHapp = status.subscriptions.some((s) => s.url === url);
      if (alreadyInHapp) continue;
      prefSpecs.push({ key: `pref:${url}`, label, url });
    }

    const prefResults = await Promise.all(
      prefSpecs.map(async (spec) => {
        const res = await fetchSubscriptionCached(spec.url, spec.key, null, spec.label, forceRefresh);
        return {
          key: spec.key,
          group: {
            key: spec.key,
            subscriptionId: null,
            title: spec.label,
            expectedCount: res.servers.length || null,
            isProviderLocked: res.isLocked,
            servers: res.servers,
          } satisfies SubscriptionGroup,
        };
      }),
    );

    for (const { key, group } of prefResults) {
      groupsMap.set(key, group);
    }
  }

  if (groupsMap.size === 0) {
    const activeSubId = status.activeServer?.subscriptionId ?? null;
    const key = activeSubId !== null ? `sub:${activeSubId}` : "sub:default";
    groupsMap.set(key, {
      key,
      subscriptionId: activeSubId,
      title: "Happ Subscription",
      expectedCount: null,
      isProviderLocked: false,
      servers: [],
    });
  }

  const upsertIntoGroup = (group: SubscriptionGroup, entry: CountryServerEntry) => {
    const existingIdx = group.servers.findIndex(
      (s) =>
        s.name.toLowerCase() === entry.name.toLowerCase() ||
        s.nameEn.toLowerCase() === entry.nameEn.toLowerCase() ||
        (Boolean(entry.host) &&
          Boolean(s.host) &&
          s.host!.toLowerCase() === entry.host!.toLowerCase() &&
          s.port === entry.port),
    );
    const enriched = withLocalizedNames({
      ...entry,
      subscriptionId: group.subscriptionId,
      subscriptionTitle: group.title,
      groupKey: group.key,
    });
    if (existingIdx < 0) {
      group.servers.push(enriched);
    } else {
      const prev = group.servers[existingIdx];
      group.servers[existingIdx] = withLocalizedNames({
        ...enriched,
        ...prev,
        subscriptionId: group.subscriptionId,
        subscriptionTitle: group.title,
        groupKey: group.key,
        host: prev.host ?? enriched.host,
        port: prev.port ?? enriched.port,
        serverId: prev.serverId ?? enriched.serverId,
        guid: prev.guid ?? enriched.guid,
      });
    }
  };

  const orderedGroups = Array.from(groupsMap.values());
  const defaultGroup = orderedGroups[0];

  if (status.activeServer?.name) {
    const targetGroup =
      (status.activeServer.subscriptionId !== null
        ? groupsMap.get(`sub:${status.activeServer.subscriptionId}`)
        : undefined) ?? defaultGroup;
    const clean = stripLeadingFlag(status.activeServer.name) || status.activeServer.name;
    upsertIntoGroup(
      targetGroup,
      withLocalizedNames({
        id: `active:${targetGroup.key}:${clean.toLowerCase()}`,
        name: clean,
        flag: getCountryFlag(status.activeServer.name),
        host: status.activeServer.host,
        port: status.activeServer.port,
        serverId: status.activeServer.serverId,
        subscriptionId: targetGroup.subscriptionId,
        subscriptionTitle: targetGroup.title,
        groupKey: targetGroup.key,
        guid: status.activeServer.guid,
        source: "active",
      }),
    );
  }

  for (const item of [...discovered, ...custom]) {
    const byKey = item.groupKey ? groupsMap.get(item.groupKey) : undefined;
    const bySubId =
      !byKey && item.subscriptionId !== null && item.subscriptionId !== undefined
        ? groupsMap.get(`sub:${item.subscriptionId}`)
        : undefined;
    const byTitle =
      !byKey && !bySubId && item.subscriptionTitle
        ? orderedGroups.find((g) => g.title.toLowerCase() === item.subscriptionTitle!.toLowerCase())
        : undefined;
    const targetGroup = byKey ?? bySubId ?? byTitle ?? defaultGroup;
    upsertIntoGroup(targetGroup, item);
  }

  const allServers = orderedGroups.flatMap((g) => g.servers);
  const existingEnNames = new Set(allServers.map((s) => s.nameEn.toLowerCase()));

  const presetCountries: CountryServerEntry[] = COUNTRY_DICTIONARY.filter(
    (c) => c.preset && !existingEnNames.has(c.en.toLowerCase()),
  ).map((c) => ({
    id: `preset:${c.en.toLowerCase()}`,
    name: c.en,
    nameEn: c.en,
    nameRu: c.ru,
    flag: c.flag,
    source: "preset",
  }));

  return {
    groups: orderedGroups,
    allServers,
    presetCountries,
  };
}
