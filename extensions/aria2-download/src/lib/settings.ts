import { Aria2Settings, DEFAULT_SETTINGS } from "./types";

const SIZE_PATTERN = /^(\d+)([KMG])?$/i;
const LIMIT_PATTERN = /^(0|[0-9]+[KMG]?)$/i;
const PROXY_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;

function parseSizeBytes(value: string): number | null {
  const match = SIZE_PATTERN.exec(value.trim());
  if (!match) return null;
  const amount = Number.parseInt(match[1], 10);
  if (!Number.isFinite(amount)) return null;
  const unit = (match[2] ?? "").toUpperCase();
  const multiplier =
    unit === "G"
      ? 1024 ** 3
      : unit === "M"
        ? 1024 ** 2
        : unit === "K"
          ? 1024
          : 1;
  return amount * multiplier;
}

export function normalizeSettings(
  raw: Partial<Aria2Settings> | undefined,
): Aria2Settings {
  return { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
}

export function validateSettings(settings: Aria2Settings): string[] {
  const errors: string[] = [];
  const integer = (value: number, min: number, max: number, name: string) => {
    if (!Number.isInteger(value) || value < min || value > max) {
      errors.push(`${name} must be an integer between ${min} and ${max}`);
    }
  };
  const singleLine = (value: string, name: string) => {
    if (/[\r\n]/.test(value)) {
      errors.push(`${name} must be a single line`);
    }
  };

  integer(settings.rpcPort, 1024, 65535, "RPC port");
  integer(settings.connections, 1, 16, "Connections");
  integer(settings.split, 1, 16, "Split");
  integer(settings.maxConcurrentDownloads, 1, 10, "Max concurrent downloads");
  integer(settings.connectTimeout, 1, 600, "Connect timeout");
  integer(settings.timeout, 1, 3600, "Timeout");
  integer(settings.maxTries, 1, 100, "Max tries");
  integer(settings.retryWait, 0, 600, "Retry wait");
  integer(settings.saveSessionInterval, 10, 300, "Save session interval");
  integer(settings.listenPort, 1024, 65535, "BT listen port");
  integer(settings.dhtListenPort, 1024, 65535, "DHT listen port");
  integer(settings.btMaxPeers, 1, 1000, "BT max peers");
  integer(settings.seedTime, 0, 100000, "Seed time");

  singleLine(settings.downloadDir, "Download directory");
  singleLine(settings.minSplitSize, "Min split size");
  singleLine(settings.diskCache, "Disk cache");
  singleLine(settings.allProxy, "All proxy");
  singleLine(settings.noProxy, "No proxy");
  singleLine(settings.maxOverallDownloadLimit, "Max overall download");
  singleLine(settings.maxOverallUploadLimit, "Max overall upload");
  singleLine(settings.lowestSpeedLimit, "Lowest speed limit");

  const isDrivePath = /^[a-zA-Z]:[\\/]/.test(settings.downloadDir);
  const isUncPath = /^\\\\[^\\/]+[\\/][^\\/]+/.test(settings.downloadDir);
  const pathBody = settings.downloadDir.replace(/^[a-zA-Z]:|^\\\\/, "");
  if (
    !settings.downloadDir ||
    (!isDrivePath && !isUncPath) ||
    /["<>|:*?]/.test(pathBody)
  ) {
    errors.push("Download directory must be a valid absolute Windows path");
  }
  const minSplitBytes = parseSizeBytes(settings.minSplitSize);
  if (
    minSplitBytes === null ||
    minSplitBytes < 1024 ** 2 ||
    minSplitBytes > 1024 ** 3
  ) {
    errors.push("Min split size must be between 1M and 1024M");
  }
  const diskCacheBytes = parseSizeBytes(settings.diskCache);
  if (
    diskCacheBytes === null ||
    diskCacheBytes < 16 * 1024 ** 2 ||
    diskCacheBytes > 1024 ** 3
  ) {
    errors.push("Disk cache must be between 16M and 1024M");
  }
  if (!LIMIT_PATTERN.test(settings.maxOverallDownloadLimit.trim())) {
    errors.push("Max overall download must be 0 or a size like 2M");
  }
  if (!LIMIT_PATTERN.test(settings.maxOverallUploadLimit.trim())) {
    errors.push("Max overall upload must be 0 or a size like 2M");
  }
  if (!LIMIT_PATTERN.test(settings.lowestSpeedLimit.trim())) {
    errors.push("Lowest speed limit must be 0 or a size like 100K");
  }
  if (
    settings.fileAllocation !== "none" &&
    settings.fileAllocation !== "prealloc"
  ) {
    errors.push("File allocation must be none or prealloc");
  }
  if (!["system", "direct", "custom"].includes(settings.proxyMode)) {
    errors.push("Proxy mode must be system, direct or custom");
  }
  if (settings.proxyMode === "custom") {
    const trimmedProxy = settings.allProxy.trim();
    if (!trimmedProxy) {
      errors.push("Custom proxy mode requires a proxy URL");
    } else if (!PROXY_SCHEME_PATTERN.test(trimmedProxy)) {
      errors.push(
        "All proxy must include a scheme, e.g. http://127.0.0.1:7890",
      );
    }
  }
  if (
    !Number.isFinite(settings.seedRatio) ||
    settings.seedRatio < 0 ||
    settings.seedRatio > 100
  ) {
    errors.push("Seed ratio must be between 0 and 100");
  }

  return errors;
}
