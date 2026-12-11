// This install's random id (what the free batches are counted against) and its Clapback for Raycast license key,
// kept in the extension's local storage. The key comes from the thanks page after paying (worker/src/raycast.ts).

import { LocalStorage, open, showToast, Toast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { identity, post, prefs } from "./api";

const INSTALL = "installId";
/** LocalStorage key for the license, stored as JSON like useLocalStorage does (set-license-key.tsx reads it that way). */
export const LICENSE = "license";
/** Where early builds kept the key as a plain string. */
const LEGACY_LICENSE = "licenseKey";

export async function getInstallId(): Promise<string> {
  const known = await LocalStorage.getItem<string>(INSTALL);
  if (known) return known;
  const id = randomUUID();
  await LocalStorage.setItem(INSTALL, id);
  return id;
}

export async function getLicenseKey(): Promise<string | undefined> {
  const stored = await LocalStorage.getItem<string>(LICENSE);
  if (stored) {
    try {
      const key = JSON.parse(stored);
      if (typeof key === "string" && key) return key;
    } catch {
      /* not JSON: ignore it */
    }
  }
  const legacy = await LocalStorage.getItem<string>(LEGACY_LICENSE);
  if (!legacy) return undefined;
  await LocalStorage.setItem(LICENSE, JSON.stringify(legacy));
  await LocalStorage.removeItem(LEGACY_LICENSE);
  return legacy;
}

export const looksLikeKey = (key: string) => /^cbr_[0-9a-f]{32}$/.test(key.trim());

/** Checks the key with the Worker for this Mac and saves it. Throws ApiError / LicenseError / PaywallError. */
export async function activateLicense(key: string): Promise<void> {
  const k = key.trim();
  await post("/raycast/license", {}, { "x-install-id": await getInstallId(), "x-license-key": k });
  await LocalStorage.setItem(LICENSE, JSON.stringify(k));
}

export const upgradeUrl = () => `${prefs().base}/raycast/upgrade`;

/** Opens Stripe's billing portal (cancel, change card, receipts) for this install's license. */
export async function openSubscription(): Promise<void> {
  if (!(await getLicenseKey())) {
    await showToast({ style: Toast.Style.Failure, title: "No license key", message: "Set your license key first." });
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: "Opening your subscription…" });
  try {
    const { url } = await post<{ url: string }>("/raycast/portal", {}, await identity());
    await open(url);
    await toast.hide();
  } catch (e) {
    toast.style = Toast.Style.Failure;
    toast.title = "Couldn't open your subscription";
    toast.message = e instanceof Error ? e.message : String(e);
  }
}
