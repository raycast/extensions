import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { createHash } from "node:crypto";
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
  nextPollAtMs?: number;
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

function fingerprint(key: string) {
  return "sha256:" + createHash("sha256").update(key).digest("hex");
}

// Upgrade any previous development build's ignored credentials in place.
async function ignoredFingerprint(name: string) {
  const value = await LocalStorage.getItem<string>(name);
  if (!value || value.startsWith("sha256:")) return value;
  const digest = fingerprint(value);
  await LocalStorage.setItem(name, digest);
  return digest;
}

export async function resolveApiKey(): Promise<string> {
  const fromPref = getPreferenceValues<Preferences>().apiKey?.trim();
  const [ignoredPref, ignoredDisk] = await Promise.all([
    ignoredFingerprint(STORAGE_KEY_IGNORED_PREF),
    ignoredFingerprint(STORAGE_KEY_IGNORED_DISK),
  ]);
  if (ignoredPref && (!fromPref || fingerprint(fromPref) !== ignoredPref)) {
    await LocalStorage.removeItem(STORAGE_KEY_IGNORED_PREF);
    await LocalStorage.removeItem(STORAGE_KEY_API);
  }
  if (fromPref && fingerprint(fromPref) !== ignoredPref) return fromPref;
  const stored = await LocalStorage.getItem<string>(STORAGE_KEY_API);
  if (stored) return stored;
  const disk = readDiskKey();
  return disk && fingerprint(disk) !== ignoredDisk ? disk : "";
}

async function saveApiKey(apiKey: string): Promise<void> {
  const pref = getPreferenceValues<Preferences>().apiKey?.trim();
  if (pref && pref !== apiKey) {
    await LocalStorage.setItem(STORAGE_KEY_IGNORED_PREF, fingerprint(pref));
  } else {
    await LocalStorage.removeItem(STORAGE_KEY_IGNORED_PREF);
  }
  await LocalStorage.setItem(STORAGE_KEY_API, apiKey);
  await LocalStorage.removeItem(STORAGE_KEY_DEVICE);
}

export async function clearStoredApiKey(): Promise<{
  hasPreferenceKey: boolean;
}> {
  await LocalStorage.removeItem(STORAGE_KEY_API);
  await LocalStorage.removeItem(STORAGE_KEY_DEVICE);
  await LocalStorage.removeItem(STORAGE_KEY_IGNORED_PREF);
  const fromDisk = readDiskKey();
  if (fromDisk) {
    await LocalStorage.setItem(STORAGE_KEY_IGNORED_DISK, fingerprint(fromDisk));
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
      !Number.isFinite(parsed.expiresAtMs) ||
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

export async function startDeviceSignIn(
  signal: AbortSignal,
): Promise<PendingDeviceSession> {
  const resp = await fetch(`${BASE_URL}/v1/oauth/device`, {
    signal,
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
  signal.throwIfAborted();
  const expiresIn = Number(body.expires_in);
  if (!(expiresIn > 0)) throw new Error("Missing sign-in expiration");
  const intervalSeconds = Number(body.interval) || 5;
  const session: PendingDeviceSession = {
    deviceCode: body.device_code,
    userCode: String(body.user_code || ""),
    verificationUrl: String(
      body.verification_uri_complete ||
        body.verification_uri ||
        `${BASE_URL}/app/api`,
    ),
    tokenEndpoint: String(body.token_endpoint || `${BASE_URL}/v1/oauth/token`),
    intervalSeconds,
    nextPollAtMs: Date.now() + intervalSeconds * 1000,
    expiresAtMs: Date.now() + expiresIn * 1000,
  };
  await LocalStorage.setItem(STORAGE_KEY_DEVICE, JSON.stringify(session));
  return session;
}

export async function checkDeviceSignInOnce(
  session: PendingDeviceSession,
  signal: AbortSignal,
): Promise<PendingDeviceSession | null> {
  const assertCurrent = async () => {
    signal.throwIfAborted();
    const current = await getPendingDeviceSession();
    signal.throwIfAborted();
    if (current?.deviceCode !== session.deviceCode) {
      throw new Error("Sign-in expired or replaced. Start a new sign-in.");
    }
    return current;
  };
  const current = await assertCurrent();
  if (Date.now() < (current.nextPollAtMs ?? 0)) return current;
  const resp = await fetch(current.tokenEndpoint, {
    signal,
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
    body: new URLSearchParams({
      grant_type: DEVICE_GRANT_TYPE,
      device_code: current.deviceCode,
    }).toString(),
  });
  const body = await parseJson(resp);
  await assertCurrent();
  if (
    resp.ok &&
    typeof body.access_token === "string" &&
    body.access_token.trim()
  ) {
    await saveApiKey(body.access_token.trim());
    return null;
  }
  if (body.error !== "authorization_pending" && body.error !== "slow_down") {
    await clearPendingDeviceSession();
    throw new SuprsonicApiError(
      String(
        body.error_description || body.error || "Could not verify sign-in",
      ),
      resp.status,
    );
  }
  // RFC 8628 section 3.5 increases all subsequent intervals by five seconds.
  const intervalSeconds =
    current.intervalSeconds + (body.error === "slow_down" ? 5 : 0);
  const updated = {
    ...current,
    intervalSeconds,
    nextPollAtMs: Date.now() + intervalSeconds * 1000,
  };
  await LocalStorage.setItem(STORAGE_KEY_DEVICE, JSON.stringify(updated));
  return updated;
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
