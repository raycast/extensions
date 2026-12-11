import { LocalStorage, Toast, open, showToast } from "@raycast/api";
import {
  ACCESS_CACHE_KEY,
  API_BASE,
  AUTH_API_URL,
  PENDING_SIGN_IN_KEY,
  PRODUCT,
  SESSION_TOKEN_KEY,
} from "./constants";
import type { ExtensionAccess } from "./types";
import { readJson, writeJson } from "./storage";

type DeviceStartResponse = {
  deviceCode?: unknown;
  expiresIn?: unknown;
  interval?: unknown;
  error?: unknown;
};

type DeviceStatusResponse = {
  status?: unknown;
  token?: unknown;
  access?: unknown;
  error?: unknown;
};

type PendingSignIn = {
  deviceCode: string;
  deadline: number;
  interval: number;
};

type ApprovedSession = { token: string; access: ExtensionAccess };
const DEVICE_CODE_PATTERN = /^[A-Za-z0-9_-]{16,256}$/;
let approvalPoll: Promise<ApprovedSession> | undefined;

export async function getSessionToken(): Promise<string> {
  return (await LocalStorage.getItem<string>(SESSION_TOKEN_KEY)) || "";
}

export async function getCachedAccess(): Promise<ExtensionAccess | undefined> {
  return readJson<ExtensionAccess | undefined>(ACCESS_CACHE_KEY, undefined);
}

export async function refreshAccess(token: string): Promise<{
  token: string;
  access?: ExtensionAccess;
}> {
  if (!token) return { token: "" };

  try {
    const response = await fetch(`${AUTH_API_URL}/entitlements/me`, {
      redirect: "error",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      await clearSession(token);
      return { token: "" };
    }

    if (!response.ok) {
      return { token, access: await getCachedAccess() };
    }

    const payload = (await response.json()) as Record<string, unknown>;
    const access = normalizeAccess(payload.access);
    if (access && (await getSessionToken()) === token) {
      await writeJson(ACCESS_CACHE_KEY, access);
    }
    return { token, access };
  } catch {
    return { token, access: await getCachedAccess() };
  }
}

export async function beginSignIn(): Promise<ApprovedSession> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Opening IconSearch sign-in",
    message: "Approve the browser link to connect Raycast.",
  });

  try {
    const startResponse = await fetch(`${AUTH_API_URL}/device/start`, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        product: PRODUCT,
        clientName: "Raycast",
      }),
    });
    const startPayload = (await startResponse.json()) as DeviceStartResponse;
    if (!startResponse.ok)
      throw new Error(
        stringFrom(startPayload.error) || "Could not start sign-in.",
      );

    const deviceCode = stringFrom(startPayload.deviceCode);
    if (!DEVICE_CODE_PATTERN.test(deviceCode))
      throw new Error("The sign-in response was incomplete.");

    const expiresIn = numberFrom(startPayload.expiresIn, 600);
    const interval = Math.max(2, numberFrom(startPayload.interval, 3));
    const pending = {
      deviceCode,
      deadline: Date.now() + expiresIn * 1000,
      interval,
    };
    await writeJson(PENDING_SIGN_IN_KEY, pending);
    toast.title = "Waiting for approval";
    toast.message =
      "Finish sign-in in your browser. Raycast will update automatically.";

    await openApprovalLink(deviceCode);
    const session = await pollApproval(pending);
    toast.style = Toast.Style.Success;
    toast.title = "IconSearch connected";
    toast.message = formatAccessLabel(session.access);
    return session;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not connect IconSearch";
    toast.message =
      error instanceof Error ? error.message : "Unknown sign-in error.";
    throw error;
  }
}

export async function resumeSignIn(): Promise<ApprovedSession | undefined> {
  const pending = await readJson<PendingSignIn | undefined>(
    PENDING_SIGN_IN_KEY,
    undefined,
  );
  if (!pending) return;
  return pollApproval(pending);
}

export async function reopenSignIn(): Promise<void> {
  const pending = await readJson<PendingSignIn | undefined>(
    PENDING_SIGN_IN_KEY,
    undefined,
  );
  if (!pending || !DEVICE_CODE_PATTERN.test(pending.deviceCode)) {
    throw new Error("The approval link isn’t ready. Try again in a moment.");
  }
  if (Date.now() >= pending.deadline) {
    throw new Error("The approval link has expired. Start sign-in again.");
  }
  await openApprovalLink(pending.deviceCode);
}

function openApprovalLink(deviceCode: string) {
  const url = new URL("/connect", API_BASE);
  url.searchParams.set("product", PRODUCT);
  url.searchParams.set("code", deviceCode);
  return open(url.toString());
}

function pollApproval(pending: PendingSignIn): Promise<ApprovedSession> {
  approvalPoll ??= waitForApproval(pending).finally(() => {
    approvalPoll = undefined;
  });
  return approvalPoll;
}

async function waitForApproval({
  deviceCode,
  deadline,
  interval,
}: PendingSignIn): Promise<ApprovedSession> {
  while (Date.now() < deadline) {
    const statusResponse = await fetch(`${AUTH_API_URL}/device/status`, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ deviceCode }),
    });
    const statusPayload = (await statusResponse.json()) as DeviceStatusResponse;
    const status = stringFrom(statusPayload.status);

    if (status === "pending") {
      await delay(interval * 1000);
      continue;
    }
    if (status === "authorized") {
      const token = stringFrom(statusPayload.token);
      const access = normalizeAccess(statusPayload.access);
      if (!token || !access)
        throw new Error("The approved session was incomplete.");

      await writeJson(ACCESS_CACHE_KEY, access);
      await LocalStorage.setItem(SESSION_TOKEN_KEY, token);
      await LocalStorage.removeItem(PENDING_SIGN_IN_KEY);
      return { token, access };
    }

    if (status === "expired" || status === "invalid" || status === "consumed") {
      await LocalStorage.removeItem(PENDING_SIGN_IN_KEY);
    }
    throw new Error(
      stringFrom(statusPayload.error) ||
        (status === "consumed"
          ? "This sign-in link was already used. Start sign-in again."
          : "Could not finish account approval. Try connecting again."),
    );
  }
  await LocalStorage.removeItem(PENDING_SIGN_IN_KEY);
  throw new Error("The sign-in link expired. Please try again.");
}

export async function signOut(): Promise<void> {
  const token = await getSessionToken();
  if (token) {
    try {
      await fetch(`${AUTH_API_URL}/device/revoke`, {
        method: "POST",
        redirect: "error",
        headers: { authorization: `Bearer ${token}` },
      });
    } catch {
      // Local sign-out still removes the token if the network is unavailable.
    }
  }

  await clearSession(token);
  await LocalStorage.removeItem(PENDING_SIGN_IN_KEY);
  await showToast({
    style: Toast.Style.Success,
    title: "Signed out of IconSearch",
  });
}

async function clearSession(expectedToken: string): Promise<void> {
  if ((await getSessionToken()) !== expectedToken) return;
  await LocalStorage.removeItem(SESSION_TOKEN_KEY);
  await LocalStorage.removeItem(ACCESS_CACHE_KEY);
}

function normalizeAccess(value: unknown): ExtensionAccess | undefined {
  if (!value || typeof value !== "object") return undefined;
  const item = value as Record<string, unknown>;
  const product = stringFrom(item.product);
  const tier = stringFrom(item.tier);
  const expiresAt = stringFrom(item.expiresAt);

  if (
    product !== PRODUCT ||
    (tier !== "free" && tier !== "founder") ||
    !expiresAt
  )
    return undefined;

  return {
    email: stringFrom(item.email),
    product,
    tier,
    founderNumber:
      typeof item.founderNumber === "number" ? item.founderNumber : null,
    expiresAt,
  };
}

function formatAccessLabel(access: ExtensionAccess): string {
  if (access.tier === "founder" && access.founderNumber)
    return `Founder #${access.founderNumber}`;
  return "Free access is active.";
}

function stringFrom(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberFrom(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}
