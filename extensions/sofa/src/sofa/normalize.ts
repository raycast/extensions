/**
 * Turns the raw SOFA feeds into one dataset for all commands. Pure functions without Raycast imports,
 * so they can be unit tested.
 */
import { compareVersions } from "./format";
import { PLATFORMS } from "./platforms";
import {
  Beta,
  CveEntry,
  CveRef,
  Dataset,
  Family,
  Installer,
  Model,
  PlatformId,
  ProductKey,
  RawFamily,
  RawFeed,
  RawFeeds,
  RawRelease,
  RawSummary,
  Release,
  XProtectInfo,
} from "./types";

// ---------------------------------------------------------------------------------------------------------
// Families and releases
// ---------------------------------------------------------------------------------------------------------

/** "Golden Gate 27" → "macOS Golden Gate 27", "27" → "iOS 27", "tvOS 27" stays. */
export function familyLabel(platform: PlatformId, raw: string): string {
  const name = raw.trim();
  if (platform === "macos") return /^macOS/i.test(name) ? name : `macOS ${name}`;
  if (/^\d/.test(name)) {
    const prefix: Record<PlatformId, string> = {
      macos: "macOS",
      ios: "iOS",
      safari: "Safari",
      tvos: "tvOS",
      watchos: "watchOS",
      visionos: "visionOS",
    };
    return `${prefix[platform]} ${name}`;
  }
  return name;
}

/** The trailing number of a family name: "macOS Golden Gate 27" → "27". */
export function majorOf(label: string): string {
  return /(\d+)\s*$/.exec(label)?.[1] ?? "";
}

/**
 * A compact name for menus: "macOS Golden Gate 27.2.1", "iOS 27.2.1". The official name of an iOS release
 * is "iOS 27.2.1 and iPadOS 27.2.1".
 */
export function shortName(release: Pick<Release, "family" | "version">): string {
  return `${release.family.replace(/\s*\d+\s*$/, "")} ${release.version}`;
}

function toCves(raw: RawRelease): CveRef[] {
  const exploited = new Set(raw.ActivelyExploitedCVEs ?? []);
  const refs = new Map<string, CveRef>();
  for (const [id, flags] of Object.entries(raw.CVEs ?? {})) {
    refs.set(id, {
      id,
      exploited: flags?.ActivelyExploited === true || flags?.InKEV === true || exploited.has(id),
      inKev: flags?.InKEV === true,
    });
  }
  // The exploited list can name CVEs that are missing from the CVE map.
  for (const id of exploited) {
    if (!refs.has(id)) refs.set(id, { id, exploited: true, inKev: false });
  }
  return [...refs.values()].sort(compareCveRefs);
}

/** The order of a release's CVEs: exploited first, then newest first. */
function compareCveRefs(a: CveRef, b: CveRef): number {
  return Number(b.exploited) - Number(a.exploited) || compareCveIds(a.id, b.id);
}

/** Newest CVE first: by year, then by number. */
export function compareCveIds(a: string, b: string): number {
  const [, yearA = "0", numberA = "0"] = a.split("-");
  const [, yearB = "0", numberB = "0"] = b.split("-");
  return Number(yearB) - Number(yearA) || Number(numberB) - Number(numberA) || a.localeCompare(b);
}

function toRelease(platform: PlatformId, family: string, raw: RawRelease): Release | undefined {
  const version = raw.ProductVersion?.trim();
  if (!version) return undefined;
  const cves = toCves(raw);
  const builds = (raw.Builds ?? [])
    .filter((entry) => entry.Build)
    .map((entry) => ({ build: entry.Build as string, devices: entry.SupportedDevices ?? [] }));
  return {
    key: "",
    platform,
    family,
    name: raw.UpdateName?.trim() || `${raw.ProductName ?? family} ${version}`,
    version,
    build: raw.Build || undefined,
    allBuilds: raw.AllBuilds?.length ? raw.AllBuilds : raw.Build ? [raw.Build] : [],
    builds,
    releaseDate: raw.ReleaseDate || undefined,
    expirationDate: raw.ExpirationDate || undefined,
    securityInfo: raw.SecurityInfo || raw.Advisory?.URL || undefined,
    context: raw.SecurityInfoContext || undefined,
    severity: raw.Advisory?.Severity || undefined,
    priority: raw.UpdateSummary?.Priority || undefined,
    summary: raw.UpdateSummary?.Summary || undefined,
    recommendation: raw.UpdateSummary?.Recommendation || undefined,
    cves,
    exploitedCount: cves.filter((cve) => cve.exploited).length,
    daysSincePrevious: raw.DaysSincePreviousRelease,
    deviceScope: raw.DeviceScope || undefined,
    // macOS security releases often list their devices only per build.
    supportedDevices: [...new Set([...(raw.SupportedDevices ?? []), ...builds.flatMap((entry) => entry.devices)])],
    isLatest: false,
  };
}

function sameRelease(a: RawRelease, b: RawRelease): boolean {
  return a.ProductVersion === b.ProductVersion && (a.Build ?? "") === (b.Build ?? "");
}

function byDateThenVersion(a: Release, b: Release): number {
  return (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "") || compareVersions(b.version, a.version);
}

function toFamily(platform: PlatformId, raw: RawFamily, usedKeys: Set<string>): Family | undefined {
  const label = familyLabel(platform, raw.OSVersion ?? raw.AppVersion ?? "");
  const rawReleases = [...(raw.SecurityReleases ?? [])];
  const rawLatest = raw.Latest;
  if (rawLatest) {
    // "Latest" is normally also the first security release and then carries a few more fields (device list,
    // context); a release without security content is only in "Latest".
    const index = rawReleases.findIndex((release) => sameRelease(release, rawLatest));
    if (index === -1) rawReleases.unshift(rawLatest);
    else rawReleases[index] = { ...rawReleases[index], ...rawLatest };
  }
  const releases = rawReleases
    .map((release) => toRelease(platform, label, release))
    .filter((release): release is Release => release !== undefined)
    .sort(byDateThenVersion);
  if (releases.length === 0) return undefined;

  for (const release of releases) {
    const base = `${platform}/${label}/${release.version}/${release.build ?? ""}`;
    let key = base;
    for (let counter = 2; usedKeys.has(key); counter++) key = `${base}#${counter}`;
    usedKeys.add(key);
    release.key = key;
  }

  const latest =
    releases.find(
      (release) =>
        release.version === raw.Latest?.ProductVersion && (release.build ?? "") === (raw.Latest?.Build ?? ""),
    ) ?? releases[0];
  latest.isLatest = true;
  return { key: `${platform}/${label}`, platform, label, major: majorOf(label), latest, releases };
}

// ---------------------------------------------------------------------------------------------------------
// CVEs
// ---------------------------------------------------------------------------------------------------------

function buildCves(feeds: RawFeeds, releases: Release[]): CveEntry[] {
  const entries = new Map<string, CveEntry>();
  const entry = (id: string): CveEntry => {
    let found = entries.get(id);
    if (!found) {
      found = { id, exploited: false, inKev: false, fixedIn: [], lastFixDate: "" };
      entries.set(id, found);
    }
    return found;
  };

  for (const release of releases) {
    for (const ref of release.cves) {
      const cve = entry(ref.id);
      cve.fixedIn.push(release);
      cve.exploited ||= ref.exploited;
      cve.inKev ||= ref.inKev;
    }
  }

  // Every feed carries details for its own CVEs; the same CVE can appear in several feeds.
  for (const feed of Object.values(feeds)) {
    for (const [id, detail] of Object.entries(feed?.CVEDetails ?? {})) {
      const cve = entry(id);
      cve.exploited ||= detail.Exploited === true;
      cve.component ??= detail.Apple?.Component || undefined;
      cve.impact ??= detail.Apple?.Impact || undefined;
      cve.description ??= detail.Apple?.Description || undefined;
      cve.availableFor ??= detail.Apple?.AvailableFor || undefined;
      cve.exploitedStatement ??= detail.Apple?.ExploitedStatement || undefined;
      if (detail.KEV) {
        cve.exploited = true;
        cve.inKev = true;
        cve.kev ??= {
          dateAdded: detail.KEV.DateAdded,
          dueDate: detail.KEV.DueDate,
          ransomware: detail.KEV.KnownRansomwareCampaignUse,
          vendor: detail.KEV.VendorProject,
          product: detail.KEV.Product,
        };
      }
    }
  }

  // A CVE can be in KEV only according to CVEDetails; the releases that fix it have to count it too.
  const changed = new Set<Release>();
  for (const cve of entries.values()) {
    if (!cve.inKev) continue;
    for (const release of cve.fixedIn) {
      const ref = release.cves.find((entry) => entry.id === cve.id);
      if (!ref || (ref.inKev && ref.exploited)) continue;
      ref.inKev = true;
      ref.exploited = true;
      changed.add(release);
    }
  }
  for (const release of changed) {
    release.cves.sort(compareCveRefs);
    release.exploitedCount = release.cves.filter((ref) => ref.exploited).length;
  }

  for (const cve of entries.values()) {
    cve.fixedIn.sort(byDateThenVersion);
    cve.lastFixDate = cve.fixedIn[0]?.releaseDate ?? "";
  }
  return [...entries.values()].sort((a, b) => b.lastFixDate.localeCompare(a.lastFixDate) || compareCveIds(a.id, b.id));
}

export type CveFilter = "all" | "exploited" | "kev";

/**
 * Filters CVEs by every word of the query (ID, component, impact, description, fixing release) and returns
 * at most `limit` of them plus the total number of matches. The list has several thousand entries, which is
 * too many to hand to Raycast's own filtering.
 */
export function searchCves(
  cves: CveEntry[],
  query: string,
  filter: CveFilter = "all",
  limit = 100,
): { matches: CveEntry[]; total: number } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches: CveEntry[] = [];
  let total = 0;
  for (const cve of cves) {
    if (filter === "exploited" && !cve.exploited) continue;
    if (filter === "kev" && !cve.inKev) continue;
    if (words.length > 0) {
      const haystack = [
        cve.id,
        cve.component,
        cve.impact,
        cve.description,
        cve.kev?.vendor,
        cve.kev?.product,
        ...cve.fixedIn.map((release) => release.name),
      ]
        .join("\n")
        .toLowerCase();
      if (!words.every((word) => haystack.includes(word))) continue;
    }
    total++;
    if (matches.length < limit) matches.push(cve);
  }
  return { matches, total };
}

// ---------------------------------------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------------------------------------

function buildMacModels(feed: RawFeed, families: Family[], rawNames: Map<string, string>): Model[] {
  const boardIds = new Map<string, string[]>();
  for (const [boardId, device] of Object.entries(feed.Devices ?? {})) {
    if (!device.DeviceID) continue;
    boardIds.set(device.DeviceID, [...(boardIds.get(device.DeviceID) ?? []), boardId]);
  }
  return Object.entries(feed.Models ?? {}).map(([id, model]) => {
    const supported = new Set(model.SupportedOS ?? []);
    return {
      key: `macos/${id}`,
      platform: "macos" as const,
      id,
      name: model.MarketingName?.trim() || id,
      boardIds: (boardIds.get(id) ?? []).sort(),
      familyKeys: families
        .filter((family) => supported.has(rawNames.get(family.key) ?? ""))
        .map((family) => family.key),
    };
  });
}

function buildDeviceModels(platform: PlatformId, feed: RawFeed, families: Family[]): Model[] {
  return Object.entries(feed.Devices ?? {}).map(([id, device]) => ({
    key: `${platform}/${id}`,
    platform,
    id,
    name: device.MarketingName?.trim() || id,
    boardIds: [],
    familyKeys: families
      .filter((family) => family.releases.some((release) => release.supportedDevices.includes(id)))
      .map((family) => family.key),
  }));
}

/**
 * The newest release of a family that a model can install, with the build for that model. New hardware
 * often gets its own build, and a release can be limited to a few devices.
 */
export function latestReleaseForModel(model: Model, family: Family): { release: Release; build?: string } {
  const ids = model.platform === "macos" ? model.boardIds : [model.id];
  if (ids.length > 0) {
    for (const release of family.releases) {
      // Without a device list there is nothing to check against.
      if (release.supportedDevices.length === 0) return { release, build: release.build };
      if (!ids.some((id) => release.supportedDevices.includes(id))) continue;
      const build = release.builds.find((entry) => entry.devices.some((device) => ids.includes(device)))?.build;
      return { release, build: build ?? release.build };
    }
  }
  return { release: family.latest, build: family.latest.build };
}

/** Apple silicon Macs can be restored from an IPSW; Intel Macs cannot. */
export function isAppleSilicon(modelId: string): boolean {
  return (
    /^Mac\d/.test(modelId) ||
    /^VirtualMac/.test(modelId) ||
    /^MacBookPro18,/.test(modelId) ||
    ["Macmini9,1", "MacBookAir10,1", "MacBookPro17,1", "iMac21,1", "iMac21,2"].includes(modelId)
  );
}

// ---------------------------------------------------------------------------------------------------------
// Installers and XProtect
// ---------------------------------------------------------------------------------------------------------

function buildInstallers(feed: RawFeed | undefined): Installer[] {
  const apps = feed?.InstallationApps;
  if (!apps) return [];
  const installers = new Map<string, Installer>();
  for (const raw of [apps.LatestUMA, ...(apps.AllPreviousUMA ?? [])]) {
    if (!raw?.URL || !raw.Version) continue;
    installers.set(raw.URL, {
      kind: "InstallAssistant",
      title: raw.Title?.trim() || `macOS ${raw.Version}`,
      version: raw.Version,
      build: raw.Build ?? "",
      url: raw.URL,
      size: raw.Size,
      date: raw.PostingDate || undefined,
    });
  }
  const ipsw = apps.LatestMacIPSW;
  if (ipsw?.MacOSIPSWURL && ipsw.MacOSIPSWVersion) {
    installers.set(ipsw.MacOSIPSWURL, {
      kind: "IPSW",
      title: `macOS ${ipsw.MacOSIPSWVersion}`,
      version: ipsw.MacOSIPSWVersion,
      build: ipsw.MacOSIPSWBuild ?? "",
      url: ipsw.MacOSIPSWURL,
    });
  }
  return [...installers.values()].sort(
    (a, b) => compareVersions(b.version, a.version) || (b.date ?? "").localeCompare(a.date ?? ""),
  );
}

/** Installers for one version; those for the given build come first. */
export function installersFor(installers: Installer[], version: string, build?: string): Installer[] {
  return installers
    .filter((installer) => installer.version === version)
    .sort((a, b) => Number(b.build === build) - Number(a.build === build));
}

function buildXProtect(feed: RawFeed | undefined): XProtectInfo | undefined {
  const config = feed?.XProtectPlistConfigData;
  const payloads = feed?.XProtectPayloads;
  if (!config && !payloads) return undefined;
  return {
    config: config?.["com.apple.XProtect"],
    framework: payloads?.["com.apple.XProtectFramework.XProtect"],
    pluginService: payloads?.["com.apple.XprotectFramework.PluginService"],
    releaseDate: config?.ReleaseDate ?? payloads?.ReleaseDate,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Product keys and betas
// ---------------------------------------------------------------------------------------------------------

/** "MSU_UPDATE_26C62_patch_27.3_minor" → its parts; undefined for a key in another format. */
export function parseProductKey(key: string, fromMajor: string): ProductKey | undefined {
  const match = /^MSU_UPDATE_([0-9A-Za-z]+)_(patch|full)_([\d.]+)_(minor|major|rsr)$/.exec(key);
  if (!match) return undefined;
  return {
    key,
    build: match[1],
    variant: match[2] as ProductKey["variant"],
    version: match[3],
    kind: match[4] as ProductKey["kind"],
    fromMajor,
  };
}

function buildProductKeys(feed: RawFeed | undefined): ProductKey[] {
  const keys: ProductKey[] = [];
  for (const [fromMajor, groups] of Object.entries(feed?.ProductKeys ?? {})) {
    for (const key of [
      ...(groups.Update ?? []),
      ...(groups.Upgrade ?? []),
      ...(groups.BackgroundSecurityImprovement ?? []),
    ]) {
      const parsed = parseProductKey(key, fromMajor);
      if (parsed) keys.push(parsed);
    }
  }
  return keys;
}

const KEY_KINDS: ProductKey["kind"][] = ["minor", "major", "rsr"];

/** The keys that install one version, optionally one build of it: updates before upgrades, patch before full. */
export function productKeysFor(keys: ProductKey[], version: string, build?: string): ProductKey[] {
  return keys
    .filter((key) => compareVersions(key.version, version) === 0 && (!build || key.build === build))
    .sort(
      (a, b) =>
        KEY_KINDS.indexOf(a.kind) - KEY_KINDS.indexOf(b.kind) ||
        Number(a.variant === "full") - Number(b.variant === "full"),
    );
}

/**
 * The build most Macs need. Releases can have extra builds for new hardware, and the feed names one of
 * those as the release's build.
 */
export function universalBuild(release: Pick<Release, "build" | "builds">): string | undefined {
  const widest = [...release.builds].sort((a, b) => b.devices.length - a.devices.length)[0];
  return widest?.build ?? release.build;
}

const BETA_PREFIX: Record<PlatformId, string> = {
  macos: "macOS",
  ios: "iOS & iPadOS",
  safari: "Safari",
  tvos: "tvOS",
  watchos: "watchOS",
  visionos: "visionOS",
};

function buildBetas(summary: RawSummary | undefined): Beta[] {
  const betas: Beta[] = [];
  const entries = Object.entries(summary?.Betas ?? {});
  for (const platform of PLATFORMS) {
    const raw = entries.find(([name]) => name.toLowerCase() === platform.id)?.[1];
    if (!raw?.Version) continue;
    betas.push({
      platform: platform.id,
      name: `${BETA_PREFIX[platform.id]} ${raw.Version}`,
      version: raw.Version,
      build: raw.Build || undefined,
      released: raw.Released || undefined,
    });
  }
  return betas;
}

// ---------------------------------------------------------------------------------------------------------
// Dataset
// ---------------------------------------------------------------------------------------------------------

export function buildDataset(feeds: RawFeeds, summary?: RawSummary): Dataset {
  const families: Family[] = [];
  const models: Model[] = [];
  const lastCheck: Dataset["lastCheck"] = {};
  const usedKeys = new Set<string>();

  for (const platform of PLATFORMS) {
    const feed = feeds[platform.id];
    if (!feed) continue;
    if (feed.LastCheck) lastCheck[platform.id] = feed.LastCheck;

    // The models of the macOS feed refer to the families by their raw name ("Golden Gate 27").
    const rawNames = new Map<string, string>();
    const platformFamilies: Family[] = [];
    for (const raw of feed.OSVersions ?? feed.AppVersions ?? []) {
      const family = toFamily(platform.id, raw, usedKeys);
      if (!family) continue;
      rawNames.set(family.key, raw.OSVersion ?? raw.AppVersion ?? "");
      platformFamilies.push(family);
    }
    platformFamilies.sort((a, b) => Number(b.major) - Number(a.major));
    families.push(...platformFamilies);

    const platformModels =
      platform.id === "macos"
        ? buildMacModels(feed, platformFamilies, rawNames)
        : buildDeviceModels(platform.id, feed, platformFamilies);
    platformModels.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }) || a.id.localeCompare(b.id));
    models.push(...platformModels);
  }

  const releases = families.flatMap((family) => family.releases);
  return {
    families,
    releases,
    cves: buildCves(feeds, releases),
    models,
    installers: buildInstallers(feeds.macos),
    xprotect: buildXProtect(feeds.macos),
    productKeys: buildProductKeys(feeds.macos),
    betas: buildBetas(summary),
    lastCheck,
  };
}
