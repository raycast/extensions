/**
 * Questions the AI tools ask the dataset, answered as small plain objects. Pure functions without Raycast
 * imports.
 */
import { compareVersions, daysSince, formatBytes } from "./format";
import { installersFor, isAppleSilicon, latestReleaseForModel, searchCves, shortName } from "./normalize";
import { PLATFORMS, platformName } from "./platforms";
import { buildPlan, deferralTimeline, parseDeadline, parseDeferral, StartFrom } from "./planner";
import { CveEntry, Dataset, Family, Installer, Model, PlatformId, Release } from "./types";

/** Lists in a tool result stay short; the model can ask again with a narrower question. */
const MAX_FIXES = 12;
const MAX_CVE_IDS = 150;

// ---------------------------------------------------------------------------------------------------------
// Input parsing
// ---------------------------------------------------------------------------------------------------------

const PLATFORM_ALIASES: Record<string, PlatformId> = {
  macos: "macos",
  mac: "macos",
  osx: "macos",
  ios: "ios",
  ipados: "ios",
  iphone: "ios",
  ipad: "ios",
  iphoneos: "ios",
  safari: "safari",
  tvos: "tvos",
  appletv: "tvos",
  watchos: "watchos",
  applewatch: "watchos",
  watch: "watchos",
  visionos: "visionos",
  visionpro: "visionos",
  applevisionpro: "visionos",
};

/** "iPadOS", "Mac OS", "apple watch" → platform ID; undefined for empty input; throws for unknown names. */
export function parsePlatform(input: string | undefined): PlatformId | undefined {
  const text = input?.toLowerCase().replace(/[^a-z]/g, "");
  if (!text || text === "all" || text === "any") return undefined;
  const platform = PLATFORM_ALIASES[text];
  if (!platform) {
    throw new Error(`Unknown platform "${input}". Use one of: ${PLATFORMS.map((entry) => entry.id).join(", ")}.`);
  }
  return platform;
}

/** "macOS 26.7.3", "v27.2", " 15 " → "26.7.3", "27.2", "15" */
export function parseVersion(input: string | undefined): string {
  return /\d+(\.\d+)*/.exec(input ?? "")?.[0] ?? "";
}

export function clampLimit(limit: number | undefined, fallback: number, max: number): number {
  if (!limit || !Number.isFinite(limit)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(limit)));
}

function dateOnly(date: string | undefined): string | undefined {
  return date?.slice(0, 10) || undefined;
}

// ---------------------------------------------------------------------------------------------------------
// Releases
// ---------------------------------------------------------------------------------------------------------

export function summarizeRelease(release: Release, now: Date = new Date()) {
  return {
    platform: release.platform,
    name: release.name,
    majorVersion: release.family,
    version: release.version,
    build: release.build,
    otherBuilds:
      release.allBuilds.length > 1 ? release.allBuilds.filter((build) => build !== release.build) : undefined,
    releaseDate: dateOnly(release.releaseDate),
    daysSinceRelease: daysSince(release.releaseDate, now),
    isLatestOfMajorVersion: release.isLatest,
    onlyForSomeDevices: release.deviceScope === "device-specific" ? true : undefined,
    priority: release.priority,
    summary: release.summary,
    recommendation: release.recommendation,
    cvesFixed: release.cves.length,
    activelyExploitedCves: release.cves.filter((cve) => cve.exploited).map((cve) => cve.id),
    securityNotes: release.securityInfo,
  };
}

function summarizeInstaller(installer: Installer) {
  return {
    kind: installer.kind === "IPSW" ? "IPSW restore image (Apple silicon)" : "InstallAssistant.pkg",
    version: installer.version,
    build: installer.build || undefined,
    size: formatBytes(installer.size) || undefined,
    url: installer.url,
  };
}

/** The latest release of every major version, optionally for one platform. */
export function latestReleases(dataset: Dataset, platform?: PlatformId, now: Date = new Date()) {
  return dataset.families
    .filter((family) => !platform || family.platform === platform)
    .map((family) => summarizeRelease(family.latest, now));
}

export interface ReleaseQuery {
  platform?: PlatformId;
  /** "27" or "15" */
  majorVersion?: string;
  /** ISO date; only releases on or after it */
  since?: string;
  onlyWithExploitedCves?: boolean;
  limit?: number;
}

/** Releases newest first across the chosen platforms. */
export function findReleases(dataset: Dataset, query: ReleaseQuery, now: Date = new Date()) {
  const major = parseVersion(query.majorVersion).split(".")[0];
  const since = query.since?.trim();
  if (since && Number.isNaN(Date.parse(since))) throw new Error(`"${since}" is not a date. Use YYYY-MM-DD.`);
  const families = new Map(dataset.families.map((family) => [family.label, family]));

  const matches = dataset.releases
    .filter((release) => !query.platform || release.platform === query.platform)
    .filter((release) => !major || families.get(release.family)?.major === major)
    .filter((release) => !since || (release.releaseDate ?? "") >= since)
    .filter((release) => !query.onlyWithExploitedCves || release.exploitedCount > 0)
    .sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "") || compareVersions(b.version, a.version));
  const limit = clampLimit(query.limit, 20, 60);
  return {
    total: matches.length,
    returned: Math.min(limit, matches.length),
    releases: matches.slice(0, limit).map((release) => summarizeRelease(release, now)),
  };
}

function familyOfVersion(dataset: Dataset, platform: PlatformId, version: string): Family | undefined {
  const major = version.split(".")[0];
  return dataset.families.find((family) => family.platform === platform && family.major === major);
}

function knownMajorVersions(dataset: Dataset, platform: PlatformId): string[] {
  return dataset.families.filter((family) => family.platform === platform).map((family) => family.label);
}

/** Everything about one release, including the IDs of the CVEs it fixes. */
export function releaseDetails(dataset: Dataset, platform: PlatformId, versionInput: string, now: Date = new Date()) {
  const version = parseVersion(versionInput);
  const family = familyOfVersion(dataset, platform, version);
  const release = family?.releases.find((entry) => compareVersions(entry.version, version) === 0);
  if (!family || !release) {
    return {
      found: false as const,
      message: `${platformName(platform)} ${version || versionInput} is not in the SOFA feed.`,
      majorVersionsInFeed: knownMajorVersions(dataset, platform),
      releasesOfMajorVersion: family?.releases.map((entry) => entry.version),
    };
  }
  const ids = release.cves.map((cve) => cve.id);
  return {
    found: true as const,
    ...summarizeRelease(release, now),
    description: release.context,
    // The latest date a deferral can hold the release back; for the newest release Apple moves it forward daily.
    installableUntil: dateOnly(release.expirationDate),
    daysAfterPreviousRelease: release.daysSincePrevious,
    supportedDeviceCount: release.supportedDevices.length || undefined,
    cveIds: ids.slice(0, MAX_CVE_IDS),
    cveIdsOmitted: ids.length > MAX_CVE_IDS ? ids.length - MAX_CVE_IDS : undefined,
    installers:
      platform === "macos"
        ? installersFor(dataset.installers, release.version, release.build).map(summarizeInstaller)
        : undefined,
  };
}

/**
 * Is a version up to date? Compares it with the newer releases of its major version and with the newest
 * major version, and sums up the security fixes it is missing. A version newer than everything the feed has
 * for its major version is reported as not known.
 */
export function versionStatus(dataset: Dataset, platform: PlatformId, versionInput: string, now: Date = new Date()) {
  const version = parseVersion(versionInput);
  const families = dataset.families.filter((entry) => entry.platform === platform);
  const family = familyOfVersion(dataset, platform, version);
  const newestRelease = families[0] ? summarizeRelease(families[0].latest, now) : undefined;
  if (!version || !family) {
    return {
      known: false as const,
      message: version
        ? `${platformName(platform)} ${version} belongs to a major version that is not in the SOFA feed; it is either no longer tracked or does not exist.`
        : "No version number given.",
      majorVersionsInFeed: families.map((entry) => entry.label),
      newestRelease,
    };
  }
  // Nothing to compare with: "no newer release" would wrongly call a mistyped version up to date.
  if (family.releases.every((release) => compareVersions(version, release.version) > 0)) {
    return {
      known: false as const,
      message: `${platformName(platform)} ${version} is newer than ${shortName(family.latest)}, the latest release in the SOFA feed. It could be a beta, a release SOFA has not picked up yet, or a version that does not exist, so it cannot be confirmed as up to date.`,
      majorVersionsInFeed: families.map((entry) => entry.label),
      latestOfMajorVersion: summarizeRelease(family.latest, now),
      newestRelease,
    };
  }

  const newer = family.releases.filter((release) => compareVersions(release.version, version) > 0);
  // Fixes already contained in the installed release or an earlier one are not missing.
  const alreadyFixed = new Set<string>();
  for (const release of family.releases) {
    if (compareVersions(release.version, version) <= 0) for (const cve of release.cves) alreadyFixed.add(cve.id);
  }
  const missing = new Map<string, boolean>();
  for (const release of newer) {
    for (const cve of release.cves) {
      if (alreadyFixed.has(cve.id)) continue;
      missing.set(cve.id, (missing.get(cve.id) ?? false) || cve.exploited);
    }
  }
  const exploited = [...missing].filter(([, isExploited]) => isExploited).map(([id]) => id);
  const newestFamily = families[0];

  return {
    known: true as const,
    platform,
    version,
    majorVersion: family.label,
    inFeed: family.releases.some((release) => compareVersions(release.version, version) === 0),
    isLatestOfMajorVersion: newer.length === 0,
    isNewestMajorVersion: newestFamily.key === family.key,
    latestOfMajorVersion: summarizeRelease(family.latest, now),
    newestMajorVersion: newestFamily.key === family.key ? undefined : summarizeRelease(newestFamily.latest, now),
    newerReleasesCount: newer.length,
    missingCveCount: missing.size,
    missingActivelyExploitedCves: exploited,
    // Oldest first: the order in which the updates were released.
    newerReleases: [...newer]
      .reverse()
      .slice(-15)
      .map((release) => ({
        version: release.version,
        releaseDate: dateOnly(release.releaseDate),
        cvesFixed: release.cves.length,
        activelyExploitedCves: release.exploitedCount || undefined,
        onlyForSomeDevices: release.deviceScope === "device-specific" ? true : undefined,
      })),
  };
}

/** Download links for macOS; without a version those of the newest release. */
export function macInstallers(dataset: Dataset, versionInput?: string) {
  const version = parseVersion(versionInput);
  const wanted = version
    ? dataset.installers.filter(
        (installer) => installer.version === version || installer.version.startsWith(`${version}.`),
      )
    : dataset.installers.filter((installer) => installer.version === dataset.installers[0]?.version);
  return {
    returned: wanted.length,
    installers: wanted.slice(0, 20).map(summarizeInstaller),
    versionsWithInstallers: wanted.length === 0 ? [...new Set(dataset.installers.map((i) => i.version))] : undefined,
  };
}

// ---------------------------------------------------------------------------------------------------------
// CVEs
// ---------------------------------------------------------------------------------------------------------

export function summarizeCve(cve: CveEntry) {
  return {
    id: cve.id,
    activelyExploited: cve.exploited,
    inCisaKev: cve.inKev,
    component: cve.component,
    impact: cve.impact,
    latestFix: dateOnly(cve.lastFixDate),
    fixedIn: cve.fixedIn.slice(0, MAX_FIXES).map((release) => shortName(release)),
    fixedInOmitted: cve.fixedIn.length > MAX_FIXES ? cve.fixedIn.length - MAX_FIXES : undefined,
  };
}

export interface CveQuery {
  text?: string;
  platform?: PlatformId;
  onlyActivelyExploited?: boolean;
  onlyInCisaKev?: boolean;
  limit?: number;
}

export function findCves(dataset: Dataset, query: CveQuery) {
  let cves = dataset.cves;
  if (query.platform) cves = cves.filter((cve) => cve.fixedIn.some((release) => release.platform === query.platform));
  const filter = query.onlyInCisaKev ? "kev" : query.onlyActivelyExploited ? "exploited" : "all";
  const limit = clampLimit(query.limit, 20, 50);
  const { matches, total } = searchCves(cves, query.text ?? "", filter, limit);
  return { total, returned: matches.length, cves: matches.map(summarizeCve) };
}

/** "cve-2026-1234", "2026-1234" → "CVE-2026-1234" */
export function parseCveId(input: string): string {
  const match = /(\d{4})-(\d{3,})/.exec(input ?? "");
  return match ? `CVE-${match[1]}-${match[2]}` : (input ?? "").trim().toUpperCase();
}

export function cveDetails(dataset: Dataset, idInput: string) {
  const id = parseCveId(idInput);
  const cve = dataset.cves.find((entry) => entry.id === id);
  const nvd = `https://nvd.nist.gov/vuln/detail/${id}`;
  if (!cve) {
    return {
      found: false as const,
      message: `${id} is not in the SOFA feeds. They only cover CVEs fixed in the Apple releases SOFA tracks.`,
      nvd,
    };
  }
  return {
    found: true as const,
    id: cve.id,
    activelyExploited: cve.exploited,
    inCisaKev: cve.inKev,
    component: cve.component,
    impact: cve.impact,
    description: cve.description,
    availableFor: cve.availableFor,
    appleExploitationStatement: cve.exploitedStatement,
    cisaKev: cve.kev,
    fixedIn: cve.fixedIn.map((release) => ({
      platform: release.platform,
      release: shortName(release),
      build: release.build,
      releaseDate: dateOnly(release.releaseDate),
      securityNotes: release.securityInfo,
    })),
    nvd,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------------------------------------

export function summarizeModel(model: Model, dataset: Dataset) {
  const families = dataset.families.filter((family) => family.platform === model.platform);
  const supported = families
    .filter((family) => model.familyKeys.includes(family.key))
    .map((family) => ({ family, ...latestReleaseForModel(model, family) }));
  const newest = supported[0];
  const newestMajor = newest ? Number(newest.family.major) : undefined;
  const isMac = model.platform === "macos";
  return {
    platform: model.platform,
    name: model.name,
    identifier: model.id,
    boardIds: model.boardIds.length > 0 ? model.boardIds : undefined,
    appleSilicon: isMac ? isAppleSilicon(model.id) : undefined,
    newestSupported: newest ? { release: shortName(newest.release), build: newest.build } : null,
    supportedMajorVersions: supported.map((entry) => ({
      majorVersion: entry.family.label,
      latestVersion: entry.release.version,
      build: entry.build,
    })),
    notSupported:
      newestMajor === undefined
        ? families.map((family) => family.label)
        : families.filter((family) => Number(family.major) > newestMajor).map((family) => family.label),
    installersForNewest:
      isMac && newest
        ? installersFor(dataset.installers, newest.release.version, newest.build)
            .filter((installer) => installer.kind !== "IPSW" || isAppleSilicon(model.id))
            .map(summarizeInstaller)
        : undefined,
  };
}

/** Models whose name, identifier or board ID contains every word of the query; exact identifiers first. */
export function findModels(dataset: Dataset, queryInput: string, platform?: PlatformId, limitInput?: number) {
  const query = (queryInput ?? "").trim().toLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) throw new Error("Give a model name or identifier, e.g. 'MacBook Air M2' or 'Mac14,2'.");
  const exact = (model: Model) =>
    model.id.toLowerCase() === query || model.boardIds.some((board) => board.toLowerCase() === query);

  const matches = dataset.models
    .filter((model) => !platform || model.platform === platform)
    .filter((model) => {
      // Brackets and commas of the marketing names should not get in the way: "m2 2022" finds "(M2, 2022)".
      const haystack = `${model.name} ${model.id} ${model.boardIds.join(" ")}`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    })
    .sort((a, b) => Number(exact(b)) - Number(exact(a)));
  const limit = clampLimit(limitInput, 8, 25);
  return {
    total: matches.length,
    returned: Math.min(limit, matches.length),
    models: matches.slice(0, limit).map((model) => summarizeModel(model, dataset)),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Betas and update planning
// ---------------------------------------------------------------------------------------------------------

/** The current developer betas, optionally for one platform. */
export function betaList(dataset: Dataset, platform?: PlatformId, now: Date = new Date()) {
  const betas = dataset.betas.filter((beta) => !platform || beta.platform === platform);
  return {
    betas: betas.map((beta) => ({
      platform: beta.platform,
      name: beta.name,
      version: beta.version,
      build: beta.build,
      released: beta.released,
      daysSinceRelease: daysSince(beta.released, now),
    })),
    note:
      dataset.betas.length === 0
        ? "SOFA lists no betas at the moment, or its summary could not be loaded."
        : betas.length === 0
          ? "SOFA lists no beta for this platform. Safari betas are not tracked."
          : undefined,
  };
}

export interface PlanQuery {
  version?: string;
  build?: string;
  /** "update" or "upgrade" */
  startFrom?: string;
  deferralDays?: number;
  /** "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM" in device local time */
  deadline?: string;
}

/** A plan for one macOS update: product keys, DDM declarations, install-tonight command and dates. */
export function updatePlan(dataset: Dataset, query: PlanQuery, now: Date = new Date()) {
  const newest = dataset.families.find((family) => family.platform === "macos")?.latest.version;
  const version = parseVersion(query.version) || newest;
  if (!version) throw new Error("The macOS feed is not available.");
  const start = query.startFrom?.trim().toLowerCase();
  if (start && start !== "update" && start !== "upgrade") {
    throw new Error('startFrom is "update" (same major version) or "upgrade" (from the previous one).');
  }
  const deferralDays = parseDeferral(query.deferralDays);
  const plan = buildPlan(
    dataset,
    {
      version,
      build: query.build,
      startFrom: start as StartFrom | undefined,
      deferralDays,
      deadline: parseDeadline(query.deadline),
    },
    now,
  );
  const { release } = plan;
  return {
    target: shortName(release),
    version: release.version,
    build: plan.build,
    builds: plan.builds.map((entry) => ({ build: entry.build, macModels: entry.macs || undefined })),
    isLatestOfMajorVersion: release.isLatest,
    released: dateOnly(release.releaseDate),
    installableUntil: dateOnly(release.expirationDate),
    installableUntilMovesForward: release.isLatest ? true : undefined,
    macsStartOn: plan.fromMajor ? `${plan.fromMajor}.x (${plan.startFrom})` : undefined,
    deferralDays: plan.deferralDays,
    offeredToDeferredDevicesOn: plan.visibleOn,
    deferralTimeline: deferralTimeline(release, deferralDays, now).map((step) => ({
      deferralDays: step.days,
      offeredOn: step.date,
      inDays: step.inDays,
    })),
    productKeys: plan.keys.map((key) => key.key),
    installTonightCommand: plan.installTonight,
    ddmEnforcementDeclaration: plan.enforcement ?? "Give a deadline to get the enforcement declaration.",
    ddmSettingsDeclaration: plan.settings,
    checkCommands: plan.checkCommands,
    warnings: plan.warnings.length > 0 ? plan.warnings : undefined,
    securityNotes: release.securityInfo,
    howItWorks: "https://sofa.macadmins.io/updates/",
  };
}
