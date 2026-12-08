import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { getPreferenceValues } from "@raycast/api";

// The PyPI package that provides the `webrouter` command.
const PACKAGE = "webrouter>=0.18";
const TIMEOUT_MS = 90_000;
const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;

// Variables passed through to uv so it can download the package behind a proxy or a custom CA.
// Nothing else from Raycast's environment reaches WebRouter, so no API key is ever read or billed.
const PASS_THROUGH = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "SSL_CERT_FILE",
  "UV_INDEX_URL",
  "UV_DEFAULT_INDEX",
];

export interface SearchResult {
  url: string;
  title: string;
  description?: string | null;
  published_date?: string | null;
}

export interface SearchResponse {
  provider: string;
  query: string;
  results: SearchResult[];
}

export interface PageDocument {
  url: string;
  title?: string | null;
  content: string;
}

export interface ExtractResponse {
  provider: string;
  documents: PageDocument[];
  failures?: { url: string; error?: string }[];
}

export class WebRouterError extends Error {}

export class UvxNotFoundError extends WebRouterError {
  constructor() {
    super(
      "uv is not installed. Install it from https://docs.astral.sh/uv/ or set its path in the extension preferences.",
    );
  }
}

function uvxCandidates(): string[] {
  const home = homedir();
  return [
    join(home, ".local", "bin", "uvx"),
    "/opt/homebrew/bin/uvx",
    "/usr/local/bin/uvx",
    join(home, ".cargo", "bin", "uvx"),
  ];
}

export function findUvx(configured?: string): string {
  const custom = configured?.trim();
  if (custom) {
    if (existsSync(custom)) return custom;
    throw new WebRouterError(`uvx was not found at ${custom}. Check the path in the extension preferences.`);
  }
  const found = uvxCandidates().find((path) => existsSync(path));
  if (!found) throw new UvxNotFoundError();
  return found;
}

export function keylessEnvironment(uvx: string, source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: [dirname(uvx), "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"),
    HOME: homedir(),
    TMPDIR: tmpdir(),
    LANG: "en_US.UTF-8",
  };
  for (const name of PASS_THROUGH) {
    if (source[name]) env[name] = source[name];
  }
  return env;
}

export function errorMessage(stderr: string, fallback: string): string {
  for (const line of stderr.trim().split("\n").reverse()) {
    try {
      const parsed = JSON.parse(line) as { error?: { message?: string } };
      if (parsed.error?.message) return parsed.error.message;
    } catch {
      // Not the CLI's JSON error line; uv may print progress before it.
    }
  }
  return stderr.trim().split("\n").pop() || fallback;
}

function run<T>(args: string[], signal?: AbortSignal): Promise<T> {
  const { uvxPath } = getPreferenceValues<Preferences>();
  const uvx = findUvx(uvxPath);
  return new Promise((resolve, reject) => {
    execFile(
      uvx,
      ["--quiet", "--from", PACKAGE, "webrouter", ...args],
      { env: keylessEnvironment(uvx), timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, signal },
      (error, stdout, stderr) => {
        if (error) {
          reject(new WebRouterError(errorMessage(stderr, error.message)));
          return;
        }
        try {
          resolve(JSON.parse(stdout) as T);
        } catch {
          reject(new WebRouterError("WebRouter returned output that is not JSON."));
        }
      },
    );
  });
}

export function search(query: string, limit: number, signal?: AbortSignal): Promise<SearchResponse> {
  return run<SearchResponse>(["search", query, "-n", String(limit)], signal);
}

export async function readPage(url: string, signal?: AbortSignal): Promise<PageDocument & { provider: string }> {
  const response = await run<ExtractResponse>(["extract", url, "--format", "markdown"], signal);
  const document = response.documents[0];
  if (!document?.content) {
    const reason = response.failures?.[0]?.error;
    throw new WebRouterError(reason ? `Could not read ${url}: ${reason}` : `Could not read ${url}.`);
  }
  return { ...document, provider: response.provider };
}

export function normalizeUrl(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
