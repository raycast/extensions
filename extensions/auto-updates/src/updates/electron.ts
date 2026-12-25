import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { release as darwinVersion } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import { packageFormat } from "./package-format";
import { fetchOk } from "./system";
import { BundlePackage, InstalledApp, ReleaseNotes, SelfUpdate } from "./types";
import { compareVersions, isNewer } from "./versions";

export type ElectronConfig =
  | { provider: "generic"; url: string; channel?: string }
  | { provider: "github"; owner: string; repo: string; channel?: string; private?: boolean };

type ManifestFile = { url: string; sha512: string };

export type ElectronManifest = {
  version: string;
  files?: ManifestFile[];
  releaseNotes?: string | null;
  minimumSystemVersion?: string;
  stagingPercentage?: number;
};

type GitHubRelease = { draft: boolean; html_url: string; assets: { name: string; browser_download_url: string }[] };

function isSupportedConfig(config: unknown): config is ElectronConfig {
  if (typeof config !== "object" || config === null || !("provider" in config)) return false;
  if (config.provider === "generic") return "url" in config && typeof config.url === "string";
  return config.provider === "github" && "owner" in config && "repo" in config && !("private" in config);
}

export async function readElectronConfig(app: InstalledApp): Promise<ElectronConfig | undefined> {
  const path = join(app.path, "Contents", "Resources", "app-update.yml");
  if (!existsSync(path)) return undefined;
  const config: unknown = parse(await readFile(path, "utf8"));
  return isSupportedConfig(config) ? config : undefined;
}

async function findManifest(config: ElectronConfig): Promise<{ url: string; releasePage?: string }> {
  const fileName = `${config.channel ?? "latest"}-mac.yml`;
  if (config.provider === "generic") return { url: `${config.url.replace(/\/$/, "")}/${fileName}` };
  const repository = `${config.owner}/${config.repo}`;
  if (!config.channel || config.channel === "latest") {
    const releasePage = `https://github.com/${repository}/releases/latest`;
    return { url: `${releasePage}/download/${fileName}`, releasePage };
  }
  const response = await fetchOk(`https://api.github.com/repos/${repository}/releases?per_page=20`);
  const releases = (await response.json()) as GitHubRelease[];
  const release = releases.find(({ draft, assets }) => !draft && assets.some(({ name }) => name === fileName));
  const asset = release?.assets.find(({ name }) => name === fileName);
  if (!release || !asset) throw new Error(`${repository} has no release in the ${config.channel} channel`);
  return { url: asset.browser_download_url, releasePage: release.html_url };
}

export function selectPackage(
  manifest: ElectronManifest,
  manifestUrl: string,
  arch: string,
): BundlePackage | undefined {
  const zips = (manifest.files ?? []).filter((file) => file.url.toLowerCase().endsWith(".zip"));
  const isArm = (file: ManifestFile) => file.url.includes("arm64");
  const isUniversal = (file: ManifestFile) => file.url.includes("universal");
  const file =
    (arch === "arm64" ? zips.find(isArm) : undefined) ?? zips.find(isUniversal) ?? zips.find((zip) => !isArm(zip));
  if (!file) return undefined;
  const url = new URL(file.url, manifestUrl).href;
  const format = packageFormat(url);
  return format ? { url, format, integrity: { kind: "sha512", digest: file.sha512 } } : undefined;
}

function isOffered(manifest: ElectronManifest, app: InstalledApp): boolean {
  if (!isNewer(manifest.version, app.version)) return false;
  if ((manifest.stagingPercentage ?? 100) < 100) return false;
  return !manifest.minimumSystemVersion || compareVersions(manifest.minimumSystemVersion, darwinVersion()) <= 0;
}

function toReleaseNotes(manifest: ElectronManifest, releasePage: string | undefined): ReleaseNotes | undefined {
  if (manifest.releaseNotes) return { format: "html", value: manifest.releaseNotes };
  return releasePage ? { format: "url", value: releasePage } : undefined;
}

export async function checkElectron(app: InstalledApp, config: ElectronConfig): Promise<SelfUpdate | undefined> {
  const { url, releasePage } = await findManifest(config);
  const manifest = parse(await (await fetchOk(url)).text()) as ElectronManifest;
  if (!isOffered(manifest, app)) return undefined;
  return {
    source: "app",
    id: `app:${app.path}`,
    name: app.name,
    installedVersion: app.version,
    newVersion: manifest.version,
    releaseNotes: toReleaseNotes(manifest, releasePage),
    app,
    package: selectPackage(manifest, url, process.arch),
  };
}
