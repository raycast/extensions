export const DEEPLINK_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/\S+$/;

export interface QueryParamEntry {
  key: string;
  value: string;
}

export interface DeeplinkDetails {
  url: string;
  scheme: string;
  hostAndPath: string;
  queryParamCount: number;
  queryParams: QueryParamEntry[];
  fragment: string | null;
}

export function normalizeDeeplink(input: string): string {
  return input.trim();
}

export function isValidDeeplink(input: string): boolean {
  const trimmed = normalizeDeeplink(input);
  return DEEPLINK_REGEX.test(trimmed);
}

export function extractScheme(url: string): string {
  const trimmed = normalizeDeeplink(url);
  const idx = trimmed.indexOf("://");
  if (idx <= 0) {
    return "";
  }
  return trimmed.slice(0, idx).toLowerCase();
}

export function parseDeeplinkDetails(rawUrl: string): DeeplinkDetails {
  const url = normalizeDeeplink(rawUrl);
  const scheme = extractScheme(url);
  const afterScheme = scheme ? url.slice(scheme.length + 3) : url;

  let withoutFragment = afterScheme;
  let fragment: string | null = null;
  const hashIndex = afterScheme.indexOf("#");
  if (hashIndex !== -1) {
    withoutFragment = afterScheme.slice(0, hashIndex);
    fragment = afterScheme.slice(hashIndex + 1) || null;
  }

  let hostAndPathRaw = withoutFragment;
  let queryRaw = "";
  const queryIndex = withoutFragment.indexOf("?");
  if (queryIndex !== -1) {
    hostAndPathRaw = withoutFragment.slice(0, queryIndex);
    queryRaw = withoutFragment.slice(queryIndex + 1);
  }

  const queryParams: QueryParamEntry[] = [];
  if (queryRaw.length > 0) {
    const params = new URLSearchParams(queryRaw);
    for (const [key, value] of params.entries()) {
      queryParams.push({ key, value });
    }
  }

  return {
    url,
    scheme,
    hostAndPath: hostAndPathRaw.length > 0 ? hostAndPathRaw : "/",
    queryParamCount: queryParams.length,
    queryParams,
    fragment,
  };
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function buildSimctlCommand(url: string, udid?: string): string {
  const target = udid ? shellQuote(udid) : "booted";
  return `xcrun simctl openurl ${target} ${shellQuote(url)}`;
}

export function buildAdbCommand(url: string, serial?: string): string {
  const deviceFlag = serial ? `-s ${shellQuote(serial)} ` : "";
  return `adb ${deviceFlag}shell am start -a android.intent.action.VIEW -d ${shellQuote(shellQuote(url))}`;
}

export function looksLikeBundleId(input: string): boolean {
  const trimmed = input.trim();
  return /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$/.test(trimmed);
}
