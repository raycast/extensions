import { XMLParser } from "fast-xml-parser";
import { readInfoPlist } from "./info-plist";
import { packageFormat } from "./package-format";
import { fetchOk } from "./system";
import { BundlePackage, InstalledApp, ReleaseNotes, SelfUpdate } from "./types";
import { compareVersions, isNewer } from "./versions";

type Attributes = Record<`@_${string}`, string | undefined>;

type AppcastItem = {
  enclosure?: Attributes | Attributes[];
  description?: string | { "#text"?: string; "@_sparkle:format"?: string };
  "sparkle:version"?: string;
  "sparkle:shortVersionString"?: string;
  "sparkle:minimumSystemVersion"?: string;
  "sparkle:maximumSystemVersion"?: string;
  "sparkle:minimumAutoupdateVersion"?: string;
  "sparkle:hardwareRequirements"?: string;
  "sparkle:channel"?: string;
  "sparkle:informationalUpdate"?: unknown;
  "sparkle:releaseNotesLink"?: string | { "#text"?: string };
  "sparkle:fullReleaseNotesLink"?: string | { "#text"?: string };
};

export type SparkleRelease = {
  build: string;
  version: string;
  url: string | undefined;
  signature: string | undefined;
  needsUserDecision: boolean;
  releaseNotes: ReleaseNotes | undefined;
};

export type SparkleHost = { installedBuild: string; systemVersion: string; arch: string };

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => name === "item",
});

function content(node: string | { "#text"?: string } | undefined): string | undefined {
  const value = typeof node === "string" ? node : node?.["#text"];
  return value?.trim() || undefined;
}

function isEnclosureForMac(enclosure: Attributes): boolean {
  const os = enclosure["@_sparkle:os"];
  return os === undefined || os === "macos" || os === "osx";
}

function supportsHost(item: AppcastItem, host: SparkleHost): boolean {
  const minimum = item["sparkle:minimumSystemVersion"];
  const maximum = item["sparkle:maximumSystemVersion"];
  if (minimum && compareVersions(minimum, host.systemVersion) > 0) return false;
  if (maximum && compareVersions(maximum, host.systemVersion) < 0) return false;
  return !item["sparkle:hardwareRequirements"]?.includes("arm64") || host.arch === "arm64";
}

function descriptionFormat({ description }: AppcastItem): ReleaseNotes["format"] {
  const format = typeof description === "object" ? description["@_sparkle:format"] : undefined;
  if (format === "markdown") return "markdown";
  return format === "plain-text" ? "text" : "html";
}

function toReleaseNotes(item: AppcastItem): ReleaseNotes | undefined {
  const description = content(item.description);
  if (description) return { format: descriptionFormat(item), value: description };
  const link = content(item["sparkle:releaseNotesLink"]) ?? content(item["sparkle:fullReleaseNotesLink"]);
  return link ? { format: "url", value: link } : undefined;
}

function toRelease(item: AppcastItem, host: SparkleHost): SparkleRelease | undefined {
  if (item["sparkle:channel"] || !supportsHost(item, host)) return undefined;
  const enclosure = [item.enclosure ?? []].flat().find(isEnclosureForMac);
  const build = item["sparkle:version"] ?? enclosure?.["@_sparkle:version"];
  if (!build) return undefined;
  const minimumAutoupdate = item["sparkle:minimumAutoupdateVersion"];
  return {
    build,
    version: item["sparkle:shortVersionString"] ?? enclosure?.["@_sparkle:shortVersionString"] ?? build,
    url: enclosure?.["@_url"],
    signature: enclosure?.["@_sparkle:edSignature"],
    needsUserDecision:
      item["sparkle:informationalUpdate"] !== undefined ||
      (minimumAutoupdate !== undefined && compareVersions(host.installedBuild, minimumAutoupdate) < 0),
    releaseNotes: toReleaseNotes(item),
  };
}

export function findNewestRelease(appcast: string, host: SparkleHost): SparkleRelease | undefined {
  const feed = parser.parse(appcast) as { rss?: { channel?: { item?: AppcastItem[] } } };
  if (!feed.rss?.channel) throw new Error("The update feed is not a Sparkle appcast");
  return (feed.rss.channel.item ?? [])
    .map((item) => toRelease(item, host))
    .filter((release) => release !== undefined)
    .filter((release) => isNewer(release.build, host.installedBuild))
    .sort((left, right) => compareVersions(right.build, left.build))[0];
}

export type SparkleConfig = { feedUrl: string; publicKey: string | undefined };

export async function readSparkleConfig(app: InstalledApp): Promise<SparkleConfig | undefined> {
  const info = await readInfoPlist(app.path);
  const feedUrl = info.get("SUFeedURL");
  return feedUrl ? { feedUrl: feedUrl.replace(/^['"]|['"]$/g, ""), publicKey: info.get("SUPublicEDKey") } : undefined;
}

function toPackage(release: SparkleRelease, config: SparkleConfig): BundlePackage | undefined {
  const { signature } = release;
  const { publicKey } = config;
  if (!release.url || !signature || !publicKey || release.needsUserDecision) return undefined;
  const url = new URL(release.url, config.feedUrl).href;
  const format = packageFormat(url);
  return format ? { url, format, integrity: { kind: "ed25519", publicKey, signature } } : undefined;
}

export async function checkSparkle(
  app: InstalledApp,
  config: SparkleConfig,
  systemVersion: string,
): Promise<SelfUpdate | undefined> {
  const appcast = await (await fetchOk(config.feedUrl)).text();
  const release = findNewestRelease(appcast, { installedBuild: app.build, systemVersion, arch: process.arch });
  if (!release) return undefined;
  return {
    source: "app",
    id: `app:${app.path}`,
    name: app.name,
    installedVersion: app.version,
    newVersion: release.version,
    releaseNotes: release.releaseNotes,
    app,
    package: toPackage(release, config),
  };
}
