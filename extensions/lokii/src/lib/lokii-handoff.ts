import { CaseSensitivity, QuerySort, SearchMode } from "./protocol";

export const LOKII_RELEASES_URL =
  "https://github.com/huangy7/lokii/releases/latest";
export const LOKII_BREW_COMMAND = "brew install --cask huangy7/tap/lokii";

export type LokiiWindowMode = "standard" | "floating";

export interface BuildLokiiSearchUrlParams {
  q?: string;
  select?: string;
  window?: LokiiWindowMode;
  mode?: SearchMode;
  caseSensitivity?: CaseSensitivity;
  matchPath?: boolean;
  sort?: QuerySort;
}

export interface QuicklinkDescriptor {
  name: string;
  link: string;
}

export interface HandoffEnvironment {
  findInstalledApp(): Promise<{ name: string; path: string } | undefined>;
  openUrl(url: string): Promise<void>;
  notifyNotInstalled(downloadUrl: string): Promise<void>;
  notifyOpenFailed(error: unknown): Promise<void>;
}

export const DEEP_LINK_SUPPORTED_SORTS: readonly QuerySort[] = [
  "size_desc",
  "size_asc",
  "modified_desc",
  "modified_asc",
  "created_desc",
  "created_asc",
];

const DEEP_LINK_SORT_SET = new Set<string>(DEEP_LINK_SUPPORTED_SORTS);

/**
 * Encodes query values using RFC 3986 unreserved bytes (`A-Za-z0-9-_.~`),
 * matching `lokii-core/src/bin/lokii.rs` and `LokiiDeepLink.swift`.
 */
export function percentEncodeQueryValue(value: string): string {
  const bytes = Buffer.from(value, "utf8");
  let out = "";
  for (const byte of bytes) {
    const isUnreserved =
      (byte >= 0x41 && byte <= 0x5a) ||
      (byte >= 0x61 && byte <= 0x7a) ||
      (byte >= 0x30 && byte <= 0x39) ||
      byte === 0x2d ||
      byte === 0x5f ||
      byte === 0x2e ||
      byte === 0x7e;
    if (isUnreserved) {
      out += String.fromCharCode(byte);
    } else {
      out += `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    }
  }
  return out;
}

export function buildLokiiSearchUrl(
  params: BuildLokiiSearchUrlParams = {},
): string {
  const queryParts: string[] = [];

  const q = params.q?.trim();
  if (q) {
    queryParts.push(`q=${percentEncodeQueryValue(q)}`);
  }

  const select = params.select?.trim();
  if (select) {
    queryParts.push(`select=${percentEncodeQueryValue(select)}`);
  }

  if (params.window) {
    queryParts.push(`window=${params.window}`);
  }

  if (params.mode && params.mode !== "auto") {
    queryParts.push(`mode=${params.mode}`);
  }

  if (params.caseSensitivity && params.caseSensitivity !== "auto") {
    queryParts.push(`case=${params.caseSensitivity}`);
  }

  if (params.matchPath === true) {
    queryParts.push("match_path=1");
  }

  if (params.sort && DEEP_LINK_SORT_SET.has(params.sort)) {
    queryParts.push(`sort=${params.sort}`);
  }

  if (queryParts.length === 0) {
    return "lokii://search";
  }

  return `lokii://search?${queryParts.join("&")}`;
}

export function buildQuicklinkDescriptor(params: {
  query?: string;
  window: LokiiWindowMode;
  sort?: QuerySort;
}): QuicklinkDescriptor {
  const trimmed = params.query?.trim() ?? "";
  return {
    name: trimmed ? `Lokii: ${trimmed}` : "Open Lokii Search",
    link: buildLokiiSearchUrl({
      q: trimmed || undefined,
      window: params.window,
      sort: params.sort,
    }),
  };
}

export async function handoffToLokii(
  params: BuildLokiiSearchUrlParams,
  env: HandoffEnvironment,
  options: { checkInstalled?: boolean } = {},
): Promise<boolean> {
  if (options.checkInstalled) {
    const installed = await env.findInstalledApp();
    if (!installed) {
      await env.notifyNotInstalled(LOKII_RELEASES_URL);
      return false;
    }
  }

  const deepLinkUrl = buildLokiiSearchUrl(params);
  try {
    await env.openUrl(deepLinkUrl);
    return true;
  } catch (error) {
    await env.notifyOpenFailed(error);
    return false;
  }
}
