import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { constants, mkdir, open, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { reader } from "./reader";

const run = promisify(execFile);

export type Selection = {
  code: string;
  country: string;
  city?: string;
  server?: string;
} & ({ secureCore: false; entry?: never } | { secureCore: true; entry: string; entryCode: string; server: string });
type Capabilities = { p2p: boolean; streaming: boolean; smart: boolean };
type Server = Capabilities & { entryCode?: string; entry?: string; name: string; city: string; load: number | null };
type Country = { code: string; country: string; aliases: string[]; servers: Server[] };
export type Directory = { countries: Country[]; updated: number | null; free: boolean };
export type Place = Capabilities & {
  id: string;
  title: string;
  subtitle?: string;
  target: Selection;
  count: number;
  load: number | null;
  search: string;
  kind: "country" | "city" | "server";
};

type Summary = {
  count: number;
  load: number | null;
  p2p: boolean;
  streaming: boolean;
  smart: boolean;
};

type CachedRegular = {
  v: 1;
  key: string;
  sorted: true;
  updated: number | null;
  free: boolean;
  countries: [string, string, string[]][];
  cities: string[];
  servers: [number, string, number, number | null, number][];
};

type CachedSecureCore = {
  v: 1;
  key: string;
  sorted: true;
  updated: number | null;
  free: boolean;
  countries: [string, string, string[]][];
  cities: string[];
  entries: [string, string][];
  servers: [number, string, number, number | null, number, number][];
};

const nonAscii = /[^\x20-\x7e]/;
const strictUpperServer = /^[A-Z0-9#-]+$/;
const fold = (s: string) => (nonAscii.test(s) ? s.normalize("NFKD").replace(/\p{M}/gu, "") : s).toLowerCase().trim();
const byName = (a: Place, b: Place) => a.title.localeCompare(b.title);
const byLoad = (a: Place, b: Place) => (a.load ?? 101) - (b.load ?? 101) || byName(a, b);
const emptyPlaces: Place[] = [];

const cacheVersion = 1;
// A changed reader must not reuse results from the previous one.
const readerDigest = createHash("sha256").update(reader).digest("hex");
const maxCacheBytes = 24 * 1024 * 1024;
const maxStdoutBytes = 64 * 1024 * 1024;
const countryCodePattern = /^[A-Z]{2}$/;
const defaultLocale = new Intl.Collator().resolvedOptions().locale;
const regularCacheKeys = ["cities", "countries", "free", "key", "servers", "sorted", "updated", "v"];
const secureCoreCacheKeys = ["cities", "countries", "entries", "free", "key", "servers", "sorted", "updated", "v"];

function createSummary(): Summary {
  return { count: 0, load: null, p2p: false, streaming: false, smart: false };
}

function addSummary(acc: Summary, load: number | null, p2p: boolean, streaming: boolean, smart: boolean) {
  acc.count++;
  if (load !== null && (acc.load === null || load < acc.load)) acc.load = load;
  if (p2p) acc.p2p = true;
  if (streaming) acc.streaming = true;
  if (smart) acc.smart = true;
}

function formatSubtitle(city: string, country: string) {
  return city ? (country ? `${city}, ${country}` : city) : country || "";
}

type PrebuiltRegularIndexes = {
  serverByName: Map<string, Place>;
  duplicateServers: Map<string, Place[]>;
  serversByCountry: Map<string, Place[]>;
  serversByCountryCity: Map<string, Place[]>;
  allStrictUpper: boolean;
};

function finalizeCatalog(
  countries: Place[],
  cities: Place[],
  servers: Place[],
  secureCore: boolean,
  free: boolean,
  updated: number | null,
  sorted = false,
  prebuilt?: PrebuiltRegularIndexes,
) {
  countries.sort(byName);
  cities.sort(byName);
  if (!sorted) servers.sort(byLoad);

  const countryCodes = new Set<string>();
  const cityNameCounts = new Map<string, number>();
  const cityByLower = new Map<string, Place>();
  const cityCountByCountry = new Map<string, number>();
  const citiesByCountry = new Map<string, Place[]>();
  const serverByName = prebuilt?.serverByName ?? new Map<string, Place>();
  const duplicateServers = prebuilt?.duplicateServers ?? new Map<string, Place[]>();
  const serversByCountry = prebuilt?.serversByCountry ?? new Map<string, Place[]>();
  const serversByCountryCity = prebuilt?.serversByCountryCity ?? new Map<string, Place[]>();
  const scCodes = new Set<string>();
  const scByPair = new Map<string, Place[]>();
  let scRoutes: Place[] = [];
  let allStrictUpper = prebuilt?.allStrictUpper ?? true;

  if (!secureCore) {
    for (let i = 0; i < countries.length; i++) {
      const target = countries[i].target;
      countryCodes.add(`${target.code}\0${target.country}`);
    }
    for (let i = 0; i < cities.length; i++) {
      const row = cities[i];
      const lower = (row.target.city ?? "").toLowerCase();
      const count = (cityNameCounts.get(lower) ?? 0) + 1;
      cityNameCounts.set(lower, count);
      if (count === 1) cityByLower.set(lower, row);
      const code = row.target.code;
      if (row.target.city) cityCountByCountry.set(code, (cityCountByCountry.get(code) ?? 0) + 1);
      let list = citiesByCountry.get(code);
      if (!list) {
        list = [];
        citiesByCountry.set(code, list);
      }
      list.push(row);
    }
    if (!prebuilt) {
      const nestedByCity = new Map<string, Map<string, Place[]>>();
      for (let i = 0; i < servers.length; i++) {
        const row = servers[i];
        const title = row.title;
        if (allStrictUpper && !strictUpperServer.test(title)) allStrictUpper = false;
        const existing = serverByName.get(title);
        if (!existing) {
          serverByName.set(title, row);
        } else {
          let dup = duplicateServers.get(title);
          if (!dup) {
            dup = [existing];
            duplicateServers.set(title, dup);
          }
          dup.push(row);
        }
        const code = row.target.code;
        let byCountry = serversByCountry.get(code);
        if (!byCountry) {
          byCountry = [];
          serversByCountry.set(code, byCountry);
        }
        byCountry.push(row);
        let cityMap = nestedByCity.get(code);
        if (!cityMap) {
          cityMap = new Map();
          nestedByCity.set(code, cityMap);
        }
        const city = row.target.city ?? "";
        let byCC = cityMap.get(city);
        if (!byCC) {
          byCC = [];
          cityMap.set(city, byCC);
        }
        byCC.push(row);
      }
      for (const [code, cityMap] of nestedByCity) {
        for (const [city, list] of cityMap) {
          serversByCountryCity.set(`${code}\0${city}`, list);
        }
      }
    }
  } else {
    const routes = new Map<string, Place>();
    for (let i = 0; i < servers.length; i++) {
      const row = servers[i];
      const title = row.title;
      if (allStrictUpper && !strictUpperServer.test(title)) allStrictUpper = false;
      const existing = serverByName.get(title);
      if (!existing) {
        serverByName.set(title, row);
      } else {
        let dup = duplicateServers.get(title);
        if (!dup) {
          dup = [existing];
          duplicateServers.set(title, dup);
        }
        dup.push(row);
      }
      const target = row.target;
      if (target.secureCore) {
        scCodes.add(target.code.toLowerCase());
        scCodes.add(target.entryCode.toLowerCase());
        const pair = `${target.entryCode}-${target.code}`;
        let list = scByPair.get(pair);
        if (!list) {
          list = [];
          scByPair.set(pair, list);
        }
        list.push(row);
        const route = routes.get(pair);
        if (route) route.count++;
        // The pinned server may also appear in Current Server. Give the route its own stable row.
        else routes.set(pair, { ...row, id: "route-" + pair });
      }
    }
    scRoutes = [...routes.values()].sort((a, b) => a.target.country.localeCompare(b.target.country) || byLoad(a, b));
  }

  return {
    countries,
    cities,
    servers,
    secureCore,
    free,
    updated,
    countryCodes,
    cityNameCounts,
    cityByLower,
    cityCountByCountry,
    citiesByCountry,
    serverByName,
    duplicateServers,
    serversByCountry,
    serversByCountryCity,
    scCodes,
    scRoutes,
    scByPair,
    allStrictUpper,
  };
}

export function indexDirectory(directory: Directory, secureCore = false) {
  const countries: Place[] = [],
    cities: Place[] = [],
    servers: Place[] = [];
  for (let c = 0; c < directory.countries.length; c++) {
    const { code, country, aliases, servers: items } = directory.countries[c];
    const target: Selection = { code, country, secureCore: false };
    if (secureCore) {
      const subtitles = new Map<string, string>();
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const { entry, entryCode } = item;
        const city = item.city?.trim();
        if (!entry || !entryCode || !city || !item.name.startsWith(entryCode + "-" + code + "#")) continue;
        let subtitle = subtitles.get(item.city);
        if (subtitle === undefined) {
          subtitle = formatSubtitle(item.city, country);
          subtitles.set(item.city, subtitle);
        }
        servers.push({
          id: "server-" + item.name,
          kind: "server",
          title: item.name,
          subtitle,
          target: { code, country, city, server: item.name, secureCore: true, entry, entryCode },
          count: 1,
          load: item.load,
          search: fold([item.name, entry, entryCode, country, code, ...aliases, item.city].join(" ")),
          p2p: item.p2p,
          streaming: item.streaming,
          smart: item.smart,
        });
      }
      continue;
    }
    const cityGroups = new Map<string, Summary & { subtitle: string }>();
    const countrySummary = createSummary();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const city = item.city;
      const load = item.load;
      const name = item.name;
      addSummary(countrySummary, load, item.p2p, item.streaming, item.smart);
      let group = cityGroups.get(city);
      if (!group) {
        group = {
          count: 0,
          load: null,
          p2p: false,
          streaming: false,
          smart: false,
          subtitle: formatSubtitle(city, country),
        };
        cityGroups.set(city, group);
      }
      addSummary(group, load, item.p2p, item.streaming, item.smart);
      servers.push({
        id: "server-" + name,
        kind: "server",
        title: name,
        subtitle: group.subtitle,
        target: { code, country, secureCore: false, city: city || undefined, server: name },
        count: 1,
        load,
        search: strictUpperServer.test(name) ? name.toLowerCase() : fold(name),
        p2p: item.p2p,
        streaming: item.streaming,
        smart: item.smart,
      });
    }
    if (countrySummary.count)
      countries.push({
        kind: "country",
        id: "country-" + code,
        title: country,
        search: fold([country, code, ...aliases].join(" ")),
        target,
        ...countrySummary,
      });
    for (const [city, group] of cityGroups) {
      cities.push({
        kind: "city",
        id: "city-" + code + "-" + city,
        title: city || "City unavailable",
        subtitle: country,
        search: fold(city),
        target: { code, country, secureCore: false, city },
        count: group.count,
        load: group.load,
        p2p: group.p2p,
        streaming: group.streaming,
        smart: group.smart,
      });
    }
  }
  return finalizeCatalog(countries, cities, servers, secureCore, directory.free, directory.updated, false);
}

export type Catalog = ReturnType<typeof indexDirectory>;

export function parseDirectoryWithRaw(raw: unknown, secureCore = false): { directory: Directory; catalog: Catalog } {
  if (!raw || typeof raw !== "object") throw new Error("Unexpected server directory");
  const directory = raw as Directory;
  if (!Array.isArray(directory.countries) || typeof directory.free !== "boolean")
    throw new Error("Unexpected server directory");
  return { directory, catalog: indexDirectory(directory, secureCore) };
}

export function parseDirectory(raw: unknown, secureCore = false) {
  return parseDirectoryWithRaw(raw, secureCore).catalog;
}

// Single-slot in-process cache keyed on the exact stat fingerprint of serverlist.json + reader + CLI.
let memoryCache: { key: string; catalog: Catalog } | undefined;

function abortError(signal: AbortSignal) {
  return (
    signal.reason ?? Object.assign(new Error("The operation was aborted."), { name: "AbortError", code: "ABORT_ERR" })
  );
}

// Matches proton.vpn.macos.vpn.SERVER_LIST (Path.home() / ".cache/Proton/VPN/serverlist.json").
const serverListPath = () => join(homedir(), ".cache/Proton/VPN/serverlist.json");
const cacheFilePath = (cacheDir: string, secureCore: boolean) =>
  join(cacheDir, secureCore ? "directory-sc.cache.json" : "directory-reg.cache.json");

async function fileFingerprint(filePath: string) {
  try {
    const real = await realpath(filePath);
    const info = await stat(real, { bigint: true });
    if (!info.isFile()) return;
    return {
      real,
      dev: info.dev.toString(),
      ino: info.ino.toString(),
      size: info.size.toString(),
      mtimeNs: info.mtimeNs.toString(),
    };
  } catch {
    return;
  }
}

async function directoryCacheKey(executable: string, secureCore: boolean) {
  const source = await fileFingerprint(serverListPath());
  if (!source) return;
  return createHash("sha256")
    .update(
      JSON.stringify({
        v: cacheVersion,
        mode: secureCore ? "sc" : "reg",
        cli: basename(dirname(dirname(dirname(executable)))),
        executable,
        locale: defaultLocale,
        reader: readerDigest,
        source,
      }),
    )
    .digest("hex");
}

function serializeCache(key: string, directory: Directory, catalog: Catalog): string | undefined {
  const updated = catalog.updated ?? null;
  if (updated !== null && (typeof updated !== "number" || !Number.isFinite(updated))) return;
  if (typeof catalog.free !== "boolean") return;

  const aliasesByCountry = new Map<string, string[]>();
  for (const item of directory.countries) {
    if (!Array.isArray(item.aliases) || !item.aliases.every((a) => typeof a === "string")) return;
    aliasesByCountry.set(`${item.code}\0${item.country}`, item.aliases);
  }

  const countryIndex = new Map<string, number>();
  const countries: [string, string, string[]][] = [];
  const cityIndex = new Map<string, number>();
  const cities: string[] = [];
  const entryIndex = new Map<string, number>();
  const entries: [string, string][] = [];

  const getCountry = (code: string, country: string) => {
    if (!countryCodePattern.test(code) || !country) return -1;
    const ck = `${code}\0${country}`;
    let idx = countryIndex.get(ck);
    if (idx === undefined) {
      if (countryIndex.has(code)) return -1;
      idx = countries.length;
      countryIndex.set(ck, idx);
      countryIndex.set(code, idx);
      countries.push([code, country, aliasesByCountry.get(ck) ?? []]);
    }
    return idx;
  };
  const getCity = (city: string) => {
    let idx = cityIndex.get(city);
    if (idx === undefined) {
      idx = cities.length;
      cityIndex.set(city, idx);
      cities.push(city);
    }
    return idx;
  };
  const getEntry = (entryCode: string, entry: string) => {
    if (!countryCodePattern.test(entryCode) || !entry) return -1;
    const ek = `${entryCode}\0${entry}`;
    let idx = entryIndex.get(ek);
    if (idx === undefined) {
      idx = entries.length;
      entryIndex.set(ek, idx);
      entries.push([entryCode, entry]);
    }
    return idx;
  };

  if (catalog.secureCore) {
    const servers: CachedSecureCore["servers"] = [];
    for (const row of catalog.servers) {
      const target = row.target;
      if (!target.secureCore) return;
      const ci = getCountry(target.code, target.country);
      const ei = getEntry(target.entryCode, target.entry);
      const city = target.city ?? "";
      if (
        ci < 0 ||
        ei < 0 ||
        !city ||
        city.trim() !== city ||
        !row.title.startsWith(`${target.entryCode}-${target.code}#`)
      )
        return;
      if (row.load !== null && (!Number.isInteger(row.load) || row.load < 0 || row.load > 100)) return;
      const flags = (row.p2p ? 1 : 0) | (row.streaming ? 2 : 0) | (row.smart ? 4 : 0);
      servers.push([ci, row.title, getCity(city), row.load, flags, ei]);
    }
    const payload: CachedSecureCore = {
      v: cacheVersion,
      key,
      sorted: true,
      updated,
      free: catalog.free,
      countries,
      cities,
      entries,
      servers,
    };
    return JSON.stringify(payload);
  }

  const servers: CachedRegular["servers"] = [];
  for (const row of catalog.servers) {
    const target = row.target;
    if (target.secureCore) return;
    const ci = getCountry(target.code, target.country);
    if (ci < 0 || !row.title) return;
    if (row.load !== null && (!Number.isInteger(row.load) || row.load < 0 || row.load > 100)) return;
    const flags = (row.p2p ? 1 : 0) | (row.streaming ? 2 : 0) | (row.smart ? 4 : 0);
    servers.push([ci, row.title, getCity(target.city ?? ""), row.load, flags]);
  }
  const payload: CachedRegular = {
    v: cacheVersion,
    key,
    sorted: true,
    updated,
    free: catalog.free,
    countries,
    cities,
    servers,
  };
  return JSON.stringify(payload);
}

function buildCatalogFromCache(cached: CachedRegular | CachedSecureCore, secureCore: boolean): Catalog {
  if (secureCore) {
    const data = cached as CachedSecureCore;
    const servers: Place[] = new Array(data.servers.length);
    const subtitles = new Map<number, string>();
    const cityStride = data.cities.length + 1;
    for (let i = 0; i < data.servers.length; i++) {
      const [ci, name, cityIdx, load, flags, ei] = data.servers[i];
      const [code, country, aliases] = data.countries[ci];
      const [entryCode, entry] = data.entries[ei];
      const city = data.cities[cityIdx];
      const subKey = ci * cityStride + cityIdx;
      let subtitle = subtitles.get(subKey);
      if (subtitle === undefined) {
        subtitle = formatSubtitle(city, country);
        subtitles.set(subKey, subtitle);
      }
      servers[i] = {
        id: "server-" + name,
        kind: "server",
        title: name,
        subtitle,
        target: { code, country, city, server: name, secureCore: true, entry, entryCode },
        count: 1,
        load,
        search: fold([name, entry, entryCode, country, code, ...aliases, city].join(" ")),
        p2p: (flags & 1) !== 0,
        streaming: (flags & 2) !== 0,
        smart: (flags & 4) !== 0,
      };
    }
    return finalizeCatalog([], [], servers, true, data.free, data.updated, true);
  }

  const data = cached as CachedRegular;
  const countryCount = data.countries.length;
  const cityStride = data.cities.length + 1;
  const countrySummaries: Summary[] = new Array(countryCount);
  const countryServers: Place[][] = new Array(countryCount);
  for (let ci = 0; ci < countryCount; ci++) {
    countrySummaries[ci] = createSummary();
    countryServers[ci] = [];
  }
  const cityGroups = new Map<
    number,
    { ci: number; cityIdx: number; summary: Summary; subtitle: string; servers: Place[] }
  >();
  const serverByName = new Map<string, Place>();
  const duplicateServers = new Map<string, Place[]>();
  const servers: Place[] = new Array(data.servers.length);
  let allStrictUpper = true;

  for (let i = 0; i < data.servers.length; i++) {
    const row = data.servers[i];
    const ci = row[0];
    const name = row[1];
    const cityIdx = row[2];
    const load = row[3];
    const flags = row[4];
    const [code, country] = data.countries[ci];
    const city = data.cities[cityIdx];
    const p2p = (flags & 1) !== 0;
    const streaming = (flags & 2) !== 0;
    const smart = (flags & 4) !== 0;
    addSummary(countrySummaries[ci], load, p2p, streaming, smart);
    const key = ci * cityStride + cityIdx;
    let group = cityGroups.get(key);
    if (!group) {
      group = { ci, cityIdx, summary: createSummary(), subtitle: formatSubtitle(city, country), servers: [] };
      cityGroups.set(key, group);
    }
    addSummary(group.summary, load, p2p, streaming, smart);
    const isStrict = strictUpperServer.test(name);
    if (!isStrict) allStrictUpper = false;
    const place: Place = {
      id: "server-" + name,
      kind: "server",
      title: name,
      subtitle: group.subtitle,
      target: { code, country, secureCore: false, city: city || undefined, server: name },
      count: 1,
      load,
      search: isStrict ? name.toLowerCase() : fold(name),
      p2p,
      streaming,
      smart,
    };
    servers[i] = place;
    countryServers[ci].push(place);
    group.servers.push(place);
    const existing = serverByName.get(name);
    if (!existing) {
      serverByName.set(name, place);
    } else {
      let dup = duplicateServers.get(name);
      if (!dup) {
        dup = [existing];
        duplicateServers.set(name, dup);
      }
      dup.push(place);
    }
  }

  const countries: Place[] = [];
  const serversByCountry = new Map<string, Place[]>();
  for (let ci = 0; ci < countryCount; ci++) {
    const summary = countrySummaries[ci];
    if (!summary.count) continue;
    const [code, country, aliases] = data.countries[ci];
    countries.push({
      kind: "country",
      id: "country-" + code,
      title: country,
      search: fold([country, code, ...aliases].join(" ")),
      target: { code, country, secureCore: false },
      ...summary,
    });
    const list = countryServers[ci];
    const existing = serversByCountry.get(code);
    if (!existing) serversByCountry.set(code, list);
    else existing.push(...list);
  }
  const cities: Place[] = [];
  const serversByCountryCity = new Map<string, Place[]>();
  for (const { ci, cityIdx, summary, servers: groupServers } of cityGroups.values()) {
    const [code, country] = data.countries[ci];
    const city = data.cities[cityIdx];
    cities.push({
      kind: "city",
      id: "city-" + code + "-" + city,
      title: city || "City unavailable",
      subtitle: country,
      search: fold(city),
      target: { code, country, secureCore: false, city },
      ...summary,
    });
    const ccKey = `${code}\0${city}`;
    const existing = serversByCountryCity.get(ccKey);
    if (!existing) serversByCountryCity.set(ccKey, groupServers);
    else existing.push(...groupServers);
  }
  return finalizeCatalog(countries, cities, servers, false, data.free, data.updated, true, {
    serverByName,
    duplicateServers,
    serversByCountry,
    serversByCountryCity,
    allStrictUpper,
  });
}

function parseCache(raw: unknown, expectedKey: string, secureCore: boolean): Catalog | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const obj = raw as { [key: string]: unknown };
  const keys = Object.keys(obj).sort();
  const expectedKeys = secureCore ? secureCoreCacheKeys : regularCacheKeys;
  if (keys.length !== expectedKeys.length || !keys.every((k, i) => k === expectedKeys[i])) return;
  if (obj.v !== cacheVersion || obj.key !== expectedKey || obj.sorted !== true) return;
  if (obj.updated !== null && (typeof obj.updated !== "number" || !Number.isFinite(obj.updated))) return;
  if (typeof obj.free !== "boolean") return;
  if (!Array.isArray(obj.countries) || !Array.isArray(obj.cities) || !Array.isArray(obj.servers)) return;

  const seenCodes = new Set<string>();
  for (const c of obj.countries) {
    if (
      !Array.isArray(c) ||
      c.length !== 3 ||
      typeof c[0] !== "string" ||
      !countryCodePattern.test(c[0]) ||
      seenCodes.has(c[0]) ||
      typeof c[1] !== "string" ||
      !c[1] ||
      !Array.isArray(c[2]) ||
      !c[2].every((a) => typeof a === "string")
    )
      return;
    seenCodes.add(c[0]);
  }
  for (const city of obj.cities) {
    if (typeof city !== "string") return;
  }

  const countries = obj.countries as [string, string, string[]][];
  const cities = obj.cities as string[];
  let entries: [string, string][] = [];
  if (secureCore) {
    if (!Array.isArray(obj.entries)) return;
    for (const e of obj.entries) {
      if (
        !Array.isArray(e) ||
        e.length !== 2 ||
        typeof e[0] !== "string" ||
        !countryCodePattern.test(e[0]) ||
        typeof e[1] !== "string" ||
        !e[1]
      )
        return;
    }
    entries = obj.entries as [string, string][];
  }

  const expectedTupleLen = secureCore ? 6 : 5;
  let prevLoad = -1;
  for (const row of obj.servers) {
    if (!Array.isArray(row) || row.length !== expectedTupleLen) return;
    const [ci, name, cityIdx, load, flags, ei] = row;
    if (typeof ci !== "number" || !Number.isInteger(ci) || ci < 0 || ci >= countries.length) return;
    if (typeof name !== "string" || !name) return;
    if (typeof cityIdx !== "number" || !Number.isInteger(cityIdx) || cityIdx < 0 || cityIdx >= cities.length) return;
    if (load !== null && (typeof load !== "number" || !Number.isInteger(load) || load < 0 || load > 100)) return;
    if (typeof flags !== "number" || !Number.isInteger(flags) || flags < 0 || flags > 7) return;
    const loadOrder = load ?? 101;
    if (loadOrder < prevLoad) return;
    prevLoad = loadOrder;
    if (secureCore) {
      if (typeof ei !== "number" || !Number.isInteger(ei) || ei < 0 || ei >= entries.length) return;
      const city = cities[cityIdx];
      if (!city || city.trim() !== city) return;
      if (!name.startsWith(`${entries[ei][0]}-${countries[ci][0]}#`)) return;
    }
  }

  return buildCatalogFromCache(obj as CachedRegular | CachedSecureCore, secureCore);
}

async function readCache(cacheDir: string, secureCore: boolean, expectedKey: string): Promise<Catalog | undefined> {
  let handle;
  try {
    handle = await open(
      cacheFilePath(cacheDir, secureCore),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
  } catch {
    return;
  }
  try {
    const info = await handle.stat();
    if (
      !info.isFile() ||
      (process.getuid && info.uid !== process.getuid()) ||
      (info.mode & 0o022) !== 0 ||
      info.size <= 0 ||
      info.size > maxCacheBytes
    )
      return;
    const raw: unknown = JSON.parse(await handle.readFile("utf8"));
    return parseCache(raw, expectedKey, secureCore);
  } catch {
    return;
  } finally {
    await handle.close().catch(() => undefined);
  }
}

async function writeCache(cacheDir: string, secureCore: boolean, payload: string) {
  if (Buffer.byteLength(payload, "utf8") > maxCacheBytes) return;
  let temp: string | undefined;
  try {
    await mkdir(cacheDir, { recursive: true, mode: 0o700 });
    temp = join(
      cacheDir,
      `directory-${secureCore ? "sc" : "reg"}.tmp.${process.pid}.${randomBytes(6).toString("hex")}`,
    );
    await writeFile(temp, payload, { mode: 0o600, flag: "wx" });
    await rename(temp, cacheFilePath(cacheDir, secureCore));
    temp = undefined;
  } catch {
    if (temp) await unlink(temp).catch(() => undefined);
  }
}

export async function readCachedDirectory(
  executable: string,
  secureCore = false,
  cacheDir?: string,
  signal?: AbortSignal,
): Promise<{ key?: string; catalog?: Catalog }> {
  if (signal?.aborted) throw abortError(signal);
  const key = await directoryCacheKey(executable, secureCore);
  if (signal?.aborted) throw abortError(signal);
  if (!key) return {};
  if (memoryCache?.key === key) return { key, catalog: memoryCache.catalog };
  if (cacheDir) {
    const cached = await readCache(cacheDir, secureCore, key);
    if (signal?.aborted) throw abortError(signal);
    if (cached) {
      memoryCache = { key, catalog: cached };
      return { key, catalog: cached };
    }
  }
  return { key };
}

export async function writeDirectoryCache(
  executable: string,
  secureCore: boolean,
  cacheDir: string | undefined,
  directory: Directory,
  catalog: Catalog,
  beforeKey?: string,
) {
  if (!beforeKey) return;
  const afterKey = await directoryCacheKey(executable, secureCore);
  if (afterKey !== beforeKey) return;
  memoryCache = { key: beforeKey, catalog };
  if (cacheDir) {
    const payload = serializeCache(beforeKey, directory, catalog);
    if (payload) await writeCache(cacheDir, secureCore, payload);
  }
}

export async function readDirectory(executable: string, secureCore = false, signal?: AbortSignal, cacheDir?: string) {
  const { key, catalog: cached } = await readCachedDirectory(executable, secureCore, cacheDir, signal);
  if (cached) return cached;
  const { stdout } = await run(
    join(dirname(executable), "python3"),
    ["-I", "-B", "-c", reader, secureCore ? "--secure-core" : "--servers"],
    {
      signal,
      timeout: 8000,
      maxBuffer: maxStdoutBytes,
      cwd: homedir(),
      env: {
        HOME: homedir(),
        TMPDIR: tmpdir(),
        PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
        PYTHONNOUSERSITE: "1",
        PYTHONDONTWRITEBYTECODE: "1",
      },
    },
  );
  const { directory, catalog } = parseDirectoryWithRaw(JSON.parse(stdout), secureCore);
  await writeDirectoryCache(executable, secureCore, cacheDir, directory, catalog, key);
  return catalog;
}

export function canSelect(catalog: Catalog, target: Selection) {
  if (catalog.free || catalog.secureCore !== target.secureCore) return false;
  const matches = (row: Place) => row.target.code === target.code && row.target.country === target.country;
  if (target.secureCore) {
    const check = ({ target: row }: Place) =>
      row.secureCore &&
      row.server === target.server &&
      row.entryCode === target.entryCode &&
      row.entry === target.entry &&
      row.code === target.code &&
      row.country === target.country &&
      row.city === target.city;
    const dup = catalog.duplicateServers.get(target.server);
    if (dup) return dup.some(check);
    const hit = catalog.serverByName.get(target.server);
    return !!hit && check(hit);
  }
  if (target.server) {
    const check = (row: Place) => matches(row) && row.title === target.server && row.target.city === target.city;
    const dup = catalog.duplicateServers.get(target.server);
    if (dup) return dup.some(check);
    const hit = catalog.serverByName.get(target.server);
    return !!hit && check(hit);
  }
  if (target.city !== undefined) {
    // The CLI's --city option is global, even when a country is supplied.
    if (!target.city) return false;
    const key = target.city.toLowerCase();
    if (catalog.cityNameCounts.get(key) !== 1) return false;
    const unique = catalog.cityByLower.get(key);
    return !!unique && matches(unique);
  }
  return catalog.countryCodes.has(`${target.code}\0${target.country}`);
}

export function search(catalog: Catalog, input: string, scope?: Selection) {
  const query = fold(input);
  if (catalog.secureCore) {
    if (scope && !scope.secureCore) return { countries: [], cities: [], servers: [] };
    if (!scope && !query) return { countries: [], cities: [], servers: catalog.scRoutes.slice() };
    const pool = scope ? (catalog.scByPair.get(`${scope.entryCode}-${scope.code}`) ?? emptyPlaces) : catalog.servers;
    if (scope && !query) return { countries: [], cities: [], servers: pool.slice() };
    const words = query.split(/\s+/);
    const codes = catalog.scCodes;
    const matches = pool.filter(
      ({ target, search }) =>
        target.secureCore &&
        words.every((word) =>
          codes.has(word)
            ? word === target.code.toLowerCase() || word === target.entryCode.toLowerCase()
            : search.includes(word),
        ),
    );
    if (scope || query.includes("#")) {
      if (matches.length > 1 && (!catalog.allStrictUpper || catalog.serverByName.has(query.toUpperCase()))) {
        const exact = matches.findIndex((row) => fold(row.title) === query);
        if (exact > 0) matches.unshift(...matches.splice(exact, 1));
      }
      return { countries: [], cities: [], servers: matches };
    }
    // The catalog is load-sorted. Freeze the displayed ID, even if loads change before confirmation.
    const routes = new Map<string, Place>();
    for (const row of matches) {
      const pair = row.target.secureCore ? `${row.target.entryCode}-${row.target.code}` : row.title.split("#")[0];
      const existing = routes.get(pair);
      if (existing) existing.count++;
      // The pinned server may also appear in Current Server. Give the route its own stable row.
      else routes.set(pair, { ...row, id: "route-" + pair });
    }
    const servers = [...routes.values()].sort(
      (a, b) => a.target.country.localeCompare(b.target.country) || byLoad(a, b),
    );
    return { countries: [], cities: [], servers };
  }
  const matches = (row: Place) => row.search.includes(query);
  const countries = scope ? [] : query ? catalog.countries.filter(matches) : catalog.countries.slice();
  const cityPool =
    scope?.city !== undefined || (!query && !scope)
      ? undefined
      : scope
        ? (catalog.citiesByCountry.get(scope.code) ?? emptyPlaces)
        : catalog.cities;
  const cities = !cityPool ? [] : query ? cityPool.filter(matches) : cityPool.slice();
  const serverPool =
    !query && scope?.city === undefined
      ? undefined
      : !scope
        ? catalog.servers
        : scope.city !== undefined
          ? (catalog.serversByCountryCity.get(`${scope.code}\0${scope.city}`) ?? emptyPlaces)
          : (catalog.serversByCountry.get(scope.code) ?? emptyPlaces);
  const servers = !serverPool ? [] : query ? serverPool.filter(matches) : serverPool.slice();
  // Prefer an exact ID or country code over a shorter substring match.
  if (query && servers.length > 1 && (!catalog.allStrictUpper || catalog.serverByName.has(query.toUpperCase()))) {
    const exact = servers.findIndex((row) => row.search === query);
    if (exact > 0) servers.unshift(...servers.splice(exact, 1));
  }
  if (query && countries.length > 1) {
    const code = countries.findIndex((row) => row.target.code.toLowerCase() === query);
    if (code > 0) countries.unshift(...countries.splice(code, 1));
  }
  return { countries, cities, servers };
}

export function detailWindowIds(
  visibleIds: readonly string[],
  visibleIndex: ReadonlyMap<string, number>,
  anchorId: string | undefined,
  pinnedId: string | undefined,
  head = 12,
  radius = 12,
  extraId?: string,
) {
  const ids = new Set<string>();
  const last = visibleIds.length - 1;
  if (last < 0) {
    if (pinnedId) ids.add(pinnedId);
    return ids;
  }
  const headEnd = Math.min(last, head - 1);
  for (let i = 0; i <= headEnd; i++) ids.add(visibleIds[i]);
  const anchor = anchorId !== undefined ? visibleIndex.get(anchorId) : undefined;
  if (anchor !== undefined) {
    const start = Math.max(0, anchor - radius);
    const end = Math.min(last, anchor + radius);
    for (let i = start; i <= end; i++) ids.add(visibleIds[i]);
  }
  if (extraId && visibleIndex.has(extraId)) ids.add(extraId);
  if (pinnedId) ids.add(pinnedId);
  return ids;
}

export function nextDetailAnchor(
  visibleIds: readonly string[],
  visibleIndex: ReadonlyMap<string, number>,
  currentAnchorId: string | undefined,
  selectedIndex: number,
  previousIndex: number | undefined,
  head = 12,
  radius = 12,
  margin = 6,
) {
  const last = visibleIds.length - 1;
  if (last < 0 || selectedIndex < 0 || selectedIndex > last) return currentAnchorId;
  const headEnd = Math.min(last, head - 1);
  const anchor = currentAnchorId !== undefined ? visibleIndex.get(currentAnchorId) : undefined;
  let lo = 0;
  let hi = headEnd;
  let covered = selectedIndex <= headEnd;
  if (anchor !== undefined) {
    const winStart = Math.max(0, anchor - radius);
    const winEnd = Math.min(last, anchor + radius);
    if (winStart <= headEnd + 1) {
      hi = Math.max(headEnd, winEnd);
      covered = selectedIndex <= hi;
    } else if (selectedIndex >= winStart && selectedIndex <= winEnd) {
      lo = winStart;
      hi = winEnd;
      covered = true;
    }
  }
  const step = previousIndex !== undefined ? Math.abs(selectedIndex - previousIndex) : 0;
  // When Raycast coalesces fast key repeats into multi-row jumps, recenter earlier so the cursor can't outrun the edge.
  const effectiveMargin = step >= 3 && step <= radius ? Math.min(radius - 1, margin + step) : margin;
  if (
    covered &&
    (lo === 0 || selectedIndex - lo >= effectiveMargin) &&
    (hi === last || hi - selectedIndex >= effectiveMargin)
  ) {
    return currentAnchorId;
  }
  // Shift ahead of the scroll direction while keeping backward margin to avoid reversal thrashing.
  const lookahead = Math.max(0, radius - margin - 2);
  let target = selectedIndex;
  if (previousIndex !== undefined && step <= radius) {
    if (selectedIndex > previousIndex) target = Math.min(last, selectedIndex + lookahead);
    else if (selectedIndex < previousIndex) target = Math.max(0, selectedIndex - lookahead);
  }
  return visibleIds[target];
}
