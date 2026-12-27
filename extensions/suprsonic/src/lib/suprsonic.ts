import { getPreferenceValues, LocalStorage } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BASE_URL = "https://suprsonic.ai";
export const USER_AGENT = "suprsonic-raycast/1.0.0";
export const STARTER_PACK_URL =
  "https://suprsonic.ai/get-api-key?buy_pack=starter_500&sent_by=raycast_402";
export const PRO_TRIAL_URL =
  "https://suprsonic.ai/app/subscription?plan=pro&screen_hint=signup&sent_by=raycast_402";

const STORAGE_KEY_API = "suprsonic.apiKey";
const STORAGE_KEY_DEVICE = "suprsonic.pendingDevice";
const STORAGE_KEY_IGNORED_PREF = "suprsonic.ignoredPrefKey";
const STORAGE_KEY_IGNORED_DISK = "suprsonic.ignoredDiskKey";
const DEVICE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";

export interface BillingLinks {
  packUrl: string;
  planUrl: string;
}

export class SuprsonicApiError extends Error {
  status: number;
  billingLinks?: BillingLinks;

  constructor(message: string, status: number, billingLinks?: BillingLinks) {
    super(message);
    this.name = "SuprsonicApiError";
    this.status = status;
    this.billingLinks = billingLinks;
  }
}

export interface PendingDeviceSession {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  tokenEndpoint: string;
  intervalSeconds: number;
  expiresAtMs: number;
}

export interface AccountInfo {
  email?: string;
  plan?: string;
  credits?: number;
}

function diskKeyPath(): string {
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  const root = xdg || path.join(os.homedir(), ".config");
  return path.join(root, "suprsonic", "key");
}

function readDiskKey(): string {
  try {
    return fs.readFileSync(diskKeyPath(), "utf8").trim();
  } catch {
    return "";
  }
}

function writeDiskKey(apiKey: string): void {
  try {
    const dest = diskKeyPath();
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const tmp = `${dest}.${process.pid}`;
    fs.writeFileSync(tmp, `${apiKey.trim()}\n`, { mode: 0o600 });
    fs.renameSync(tmp, dest);
  } catch {
    // Disk mirror is best-effort for CLI/SDK interoperability.
  }
}

export async function resolveApiKey(): Promise<string> {
  const prefs = getPreferenceValues<Preferences>();
  const fromPref = prefs.apiKey?.trim();
  const ignoredPref = (
    await LocalStorage.getItem<string>(STORAGE_KEY_IGNORED_PREF)
  )?.trim();
  if (fromPref && fromPref !== ignoredPref) {
    if (ignoredPref) {
      await LocalStorage.removeItem(STORAGE_KEY_IGNORED_PREF);
      await LocalStorage.removeItem(STORAGE_KEY_API);
    }
    return fromPref;
  }
  const fromStorage = (
    await LocalStorage.getItem<string>(STORAGE_KEY_API)
  )?.trim();
  if (fromStorage) return fromStorage;
  const fromDisk = readDiskKey();
  const ignoredDisk = (
    await LocalStorage.getItem<string>(STORAGE_KEY_IGNORED_DISK)
  )?.trim();
  if (fromDisk && fromDisk !== ignoredDisk) {
    return fromDisk;
  }
  return "";
}

export async function saveApiKey(apiKey: string): Promise<void> {
  const clean = apiKey.trim();
  await LocalStorage.setItem(STORAGE_KEY_API, clean);
  await LocalStorage.removeItem(STORAGE_KEY_DEVICE);
  await LocalStorage.removeItem(STORAGE_KEY_IGNORED_DISK);
  const prefs = getPreferenceValues<Preferences>();
  const fromPref = prefs.apiKey?.trim();
  if (fromPref && fromPref !== clean) {
    await LocalStorage.setItem(STORAGE_KEY_IGNORED_PREF, fromPref);
  } else {
    await LocalStorage.removeItem(STORAGE_KEY_IGNORED_PREF);
  }
  writeDiskKey(clean);
}

export async function clearStoredApiKey(): Promise<{
  hasPreferenceKey: boolean;
}> {
  await LocalStorage.removeItem(STORAGE_KEY_API);
  await LocalStorage.removeItem(STORAGE_KEY_DEVICE);
  await LocalStorage.removeItem(STORAGE_KEY_IGNORED_PREF);
  const fromDisk = readDiskKey();
  if (fromDisk) {
    await LocalStorage.setItem(STORAGE_KEY_IGNORED_DISK, fromDisk);
  }
  const prefs = getPreferenceValues<Preferences>();
  return { hasPreferenceKey: Boolean(prefs.apiKey?.trim()) };
}

export async function getPendingDeviceSession(): Promise<PendingDeviceSession | null> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY_DEVICE);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PendingDeviceSession;
    if (
      !parsed.deviceCode ||
      !parsed.expiresAtMs ||
      Date.now() >= parsed.expiresAtMs
    ) {
      await LocalStorage.removeItem(STORAGE_KEY_DEVICE);
      return null;
    }
    return parsed;
  } catch {
    await LocalStorage.removeItem(STORAGE_KEY_DEVICE);
    return null;
  }
}

export async function clearPendingDeviceSession(): Promise<void> {
  await LocalStorage.removeItem(STORAGE_KEY_DEVICE);
}

export function extract402Links(
  payload: Record<string, unknown>,
): BillingLinks {
  const sources: Record<string, unknown>[] = [payload];
  for (const key of ["detail", "error", "data"]) {
    const val = payload[key];
    if (val && typeof val === "object" && !Array.isArray(val)) {
      sources.push(val as Record<string, unknown>);
    }
  }
  let packUrl = "";
  let planUrl = "";
  for (const src of sources) {
    if (!packUrl) {
      for (const field of [
        "pack_pay_link",
        "pack_pay_url",
        "buy_credits_url",
        "checkout_url",
        "payment_url",
      ]) {
        const cand = src[field];
        if (typeof cand === "string" && cand.startsWith("http")) {
          packUrl = cand;
          break;
        }
      }
    }
    if (!planUrl) {
      for (const field of [
        "plan_pay_link",
        "plan_pay_url",
        "trial_url",
        "pro_trial_url",
      ]) {
        const cand = src[field];
        if (typeof cand === "string" && cand.startsWith("http")) {
          planUrl = cand;
          break;
        }
      }
    }
  }
  return {
    packUrl: packUrl || STARTER_PACK_URL,
    planUrl: planUrl || PRO_TRIAL_URL,
  };
}

function extractErrorMessage(
  status: number,
  payload: Record<string, unknown>,
): string {
  const detail = payload.detail;
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    const d = detail as Record<string, unknown>;
    const msg = d.detail || d.title || d.message;
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  }
  const errObj = payload.error;
  if (errObj && typeof errObj === "object" && !Array.isArray(errObj)) {
    const e = errObj as Record<string, unknown>;
    const msg = e.detail || e.title || e.message;
    if (typeof msg === "string" && msg.trim()) return msg.trim();
  }
  if (typeof payload.title === "string" && payload.title.trim())
    return payload.title.trim();
  if (typeof payload.message === "string" && payload.message.trim())
    return payload.message.trim();
  return `Suprsonic API request failed (HTTP ${status})`;
}

async function parseJson(resp: Response): Promise<Record<string, unknown>> {
  const text = await resp.text();
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { detail: String(parsed) };
  } catch {
    return { detail: text.slice(0, 400) };
  }
}

export async function startDeviceSignIn(): Promise<PendingDeviceSession> {
  const resp = await fetch(`${BASE_URL}/v1/oauth/device`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: new URLSearchParams({ client_id: "suprsonic-raycast" }).toString(),
  });
  const body = await parseJson(resp);
  if (!resp.ok || typeof body.device_code !== "string") {
    throw new SuprsonicApiError(
      String(body.error_description || extractErrorMessage(resp.status, body)),
      resp.status,
    );
  }
  const expiresIn = Number(body.expires_in) || 600;
  const session: PendingDeviceSession = {
    deviceCode: body.device_code,
    userCode: String(body.user_code || ""),
    verificationUrl: String(
      body.verification_uri_complete ||
        body.verification_uri ||
        `${BASE_URL}/app/api`,
    ),
    tokenEndpoint: String(body.token_endpoint || `${BASE_URL}/v1/oauth/token`),
    intervalSeconds: Math.max(2, Number(body.interval) || 5),
    expiresAtMs: Date.now() + expiresIn * 1000,
  };
  await LocalStorage.setItem(STORAGE_KEY_DEVICE, JSON.stringify(session));
  return session;
}

export async function checkDeviceSignInOnce(
  session: PendingDeviceSession,
): Promise<string | null> {
  const resp = await fetch(session.tokenEndpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: new URLSearchParams({
      grant_type: DEVICE_GRANT_TYPE,
      device_code: session.deviceCode,
    }).toString(),
  });
  const body = await parseJson(resp);
  if (typeof body.access_token === "string" && body.access_token.trim()) {
    await saveApiKey(body.access_token);
    return body.access_token.trim();
  }
  const err = typeof body.error === "string" ? body.error : "";
  if (
    err === "access_denied" ||
    err === "expired_token" ||
    err === "invalid_grant"
  ) {
    await clearPendingDeviceSession();
    throw new SuprsonicApiError(
      String(body.error_description || err),
      resp.status,
    );
  }
  return null;
}

export async function fetchAccount(
  apiKey: string,
): Promise<AccountInfo | null> {
  const resp = await fetch(`${BASE_URL}/v1/account`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
  });
  if (resp.status === 401 || resp.status === 403) return null;
  const body = await parseJson(resp);
  if (!resp.ok) {
    throw new SuprsonicApiError(
      extractErrorMessage(resp.status, body),
      resp.status,
    );
  }
  const data =
    body.data && typeof body.data === "object"
      ? (body.data as AccountInfo)
      : (body as AccountInfo);
  return data;
}

export async function callAgent<T = Record<string, unknown>>(
  capability: string,
  params: Record<string, unknown>,
): Promise<{ data: T; creditsUsed: number }> {
  const apiKey = await resolveApiKey();
  if (!apiKey) {
    throw new SuprsonicApiError("Not signed in to Suprsonic.", 401);
  }
  const resp = await fetch(`${BASE_URL}/v1/agent`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({ capability, params }),
  });
  const body = await parseJson(resp);
  if (!resp.ok || body.success === false) {
    const billingLinks =
      resp.status === 402 ? extract402Links(body) : undefined;
    throw new SuprsonicApiError(
      extractErrorMessage(resp.status, body),
      resp.status,
      billingLinks,
    );
  }
  const data = (
    body.data && typeof body.data === "object" ? body.data : body
  ) as T;
  const creditsUsed =
    typeof body.credits_used === "number" ? body.credits_used : 0;
  return { data, creditsUsed };
}
