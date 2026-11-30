import fs from "node:fs/promises";
import {
  Service,
  fallback as defaultServiceFile,
  type DiscoverOptions,
  type Endpoint,
  type EnsureOptions,
} from "@opencode/client/service";
import { buildEnrichedEnv, isOpenCodeV2, resolveOpenCodeBinary, verifyOpenCodeBinaryVersion } from "./binary.ts";
import { OpenCodeModelsError } from "./errors.ts";

export interface OpenCodePreferences {
  opencodePath?: string;
  serverUrl?: string;
  serverPassword?: string;
  autoStartService?: boolean;
}

export interface ServerInfoSnapshot {
  version: string;
  pid?: number;
}

export interface ServiceConnection {
  endpoint: Endpoint;
  headers?: Record<string, string>;
  info: ServerInfoSnapshot;
  isCustomServer: boolean;
}

export interface ServiceDeps {
  fetchFn?: typeof fetch;
  discoverFn?: (options?: DiscoverOptions) => Promise<Endpoint | undefined>;
  ensureFn?: (options?: EnsureOptions) => Promise<Endpoint>;
  resolveBinaryFn?: (customPath?: string) => string;
  verifyVersionFn?: (binaryPath: string, env: Record<string, string>) => Promise<string>;
  env?: NodeJS.ProcessEnv;
}

/**
 * Validates and normalises a custom OpenCode server URL.
 */
export function normalizeServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch (err) {
    throw new OpenCodeModelsError("service_unavailable", `Invalid OpenCode Server URL: "${trimmed}".`, {
      hint: "Enter a full http:// or https:// URL in extension preferences, or leave it blank to use the local OpenCode service.",
      cause: err,
    });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new OpenCodeModelsError(
      "service_unavailable",
      `Unsupported protocol "${parsed.protocol}" in Server URL "${trimmed}".`,
      { hint: "Use an http:// or https:// URL." },
    );
  }

  return trimmed.replace(/\/+$/, "");
}

/**
 * Probes GET /api/info and verifies the running server meets the OpenCode >= 2.0 requirement.
 */
export async function probeServerInfo(
  baseUrl: string,
  headers?: Record<string, string>,
  fetchFn: typeof fetch = fetch,
): Promise<ServerInfoSnapshot> {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const infoUrl = `${normalizedBase}/api/info`;

  let response: Response;
  try {
    response = await fetchFn(infoUrl, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    throw new OpenCodeModelsError("service_unavailable", `Could not reach OpenCode server at ${normalizedBase}.`, {
      hint: "Ensure OpenCode is running and accessible, or enable Auto-Start Service in preferences.",
      cause: err,
    });
  }

  if (response.status === 401 || response.status === 403) {
    throw new OpenCodeModelsError(
      "auth_failed",
      `Authentication rejected by OpenCode server at ${normalizedBase} (HTTP ${response.status}).`,
      { hint: "Check your Server Password preference." },
    );
  }

  if (!response.ok) {
    throw new OpenCodeModelsError(
      "service_unavailable",
      `OpenCode server at ${normalizedBase} returned HTTP ${response.status} on /api/info.`,
      { hint: "Verify you are pointing at an OpenCode >= 2.0 server." },
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (err) {
    throw new OpenCodeModelsError(
      "service_unavailable",
      `OpenCode server at ${normalizedBase} returned invalid JSON on /api/info.`,
      { cause: err },
    );
  }

  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : undefined;
  const version = typeof record?.version === "string" ? record.version : undefined;
  const pid = typeof record?.pid === "number" ? record.pid : undefined;

  if (!version) {
    throw new OpenCodeModelsError(
      "unsupported_version",
      `Server at ${normalizedBase} did not advertise a valid OpenCode version.`,
      { hint: "OpenCode Models requires OpenCode >= 2.0." },
    );
  }

  if (!isOpenCodeV2(version)) {
    throw new OpenCodeModelsError(
      "unsupported_version",
      `OpenCode server v${version} is too old; OpenCode >= 2.0 is required.`,
      { hint: "Upgrade OpenCode to v2.0 or newer." },
    );
  }

  return { version, pid };
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

async function waitForBusyRegisteredService(
  fetchFn: typeof fetch,
  maxWaitMs: number = 25_000,
): Promise<ServiceConnection | undefined> {
  let raw: string;
  try {
    raw = await fs.readFile(defaultServiceFile(), "utf8");
  } catch {
    return undefined;
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return undefined;
  }

  const url = typeof parsed.url === "string" ? parsed.url : undefined;
  const pid = typeof parsed.pid === "number" ? parsed.pid : undefined;
  const version = typeof parsed.version === "string" ? parsed.version : undefined;
  const password = typeof parsed.password === "string" ? parsed.password : undefined;

  if (!url || !pid || !isPidAlive(pid)) {
    return undefined;
  }
  if (version && !isOpenCodeV2(version)) {
    return undefined;
  }

  const endpoint: Endpoint = {
    url,
    auth: password ? { type: "basic", username: "opencode", password } : undefined,
  };
  const headers = Service.headers(endpoint);
  const deadline = Date.now() + maxWaitMs;

  while (Date.now() < deadline && isPidAlive(pid)) {
    try {
      const info = await probeServerInfo(url, headers, fetchFn);
      return { endpoint, headers, info, isCustomServer: false };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  return undefined;
}

/**
 * Discovers, connects to, or auto-starts a compatible (>= 2.0) OpenCode service.
 */
export async function connectToOpenCodeService(
  prefs: OpenCodePreferences,
  opts?: { forceAutoStart?: boolean; deps?: ServiceDeps },
): Promise<ServiceConnection> {
  const deps = opts?.deps ?? {};
  const fetchFn = deps.fetchFn ?? fetch;
  const discoverFn = deps.discoverFn ?? Service.discover;
  const ensureFn = deps.ensureFn ?? Service.ensure;
  const resolveBinaryFn = deps.resolveBinaryFn ?? ((custom?: string) => resolveOpenCodeBinary(custom));
  const verifyVersionFn = deps.verifyVersionFn ?? verifyOpenCodeBinaryVersion;

  const customUrl = prefs.serverUrl?.trim();
  if (customUrl) {
    const normalizedUrl = normalizeServerUrl(customUrl);
    const password = prefs.serverPassword?.trim();
    const endpoint: Endpoint = {
      url: normalizedUrl,
      auth: password ? { type: "basic", username: "opencode", password } : undefined,
    };
    const headers = Service.headers(endpoint);
    const info = await probeServerInfo(endpoint.url, headers, fetchFn);
    return {
      endpoint,
      headers,
      info,
      isCustomServer: true,
    };
  }

  let discovered = await discoverFn({ version: isOpenCodeV2 });
  if (!discovered) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    discovered = await discoverFn({ version: isOpenCodeV2 });
  }
  if (discovered) {
    const headers = Service.headers(discovered);
    const info = await probeServerInfo(discovered.url, headers, fetchFn);
    return {
      endpoint: discovered,
      headers,
      info,
      isCustomServer: false,
    };
  }

  // If OpenCode is registered with a live PID but temporarily took >2s during boot/location indexing,
  // wait patiently for it rather than letting Service.ensure() kill the user's running daemon.
  if (!deps.discoverFn) {
    const liveBusy = await waitForBusyRegisteredService(fetchFn);
    if (liveBusy) {
      return liveBusy;
    }
  }

  const shouldAutoStart = opts?.forceAutoStart === true || prefs.autoStartService !== false;
  if (!shouldAutoStart) {
    throw new OpenCodeModelsError("service_unavailable", "OpenCode background service is not running.", {
      hint: "Run `opencode serve --service` in a terminal, use the Start OpenCode Service action, or enable Auto-Start Service in preferences.",
    });
  }

  const enrichedEnv = buildEnrichedEnv(deps.env ?? process.env);
  const binaryPath = resolveBinaryFn(prefs.opencodePath);
  await verifyVersionFn(binaryPath, enrichedEnv);

  let ensured: Endpoint;
  try {
    ensured = await ensureFn({
      command: [binaryPath, "serve", "--service"],
      env: enrichedEnv,
      version: isOpenCodeV2,
    });
  } catch (err) {
    throw new OpenCodeModelsError(
      "service_unavailable",
      `Failed to start the OpenCode background service using "${binaryPath}".`,
      {
        hint: "Check that `opencode serve --service` works from your terminal.",
        cause: err,
      },
    );
  }

  const headers = Service.headers(ensured);
  const info = await probeServerInfo(ensured.url, headers, fetchFn);
  return {
    endpoint: ensured,
    headers,
    info,
    isCustomServer: false,
  };
}
