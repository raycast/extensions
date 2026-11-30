import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { DateTime } from "luxon";
import { AccessLogEntry, AccessLogPage } from "./types/AccessLogEntry";
import { ResivoDevice, ResivoOperatingMode } from "./types/ResivoDevice";
import { getDoorModeTitle } from "./utils/doorMode";

const baseUrl = "https://api.resivo.io";

let cachedToken: { value: string; expiresAt: number } | undefined;
let cachedSiteId: Promise<string> | undefined;

const getAccessToken = async () => {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }

  const { clientId, clientSecret } = getPreferenceValues<Preferences>();
  const response = await fetch(`${baseUrl}/oauth2/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
  });

  if (!response.ok) {
    throw new Error(`Sign-in failed: ${response.status} ${await response.text()}`);
  }

  const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number };
  // Renew one minute early so a token never expires in the middle of a request.
  cachedToken = { value: access_token, expiresAt: Date.now() + (expires_in - 60) * 1000 };
  return access_token;
};

const request = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
  const response = await fetch(`${baseUrl}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${await getAccessToken()}`,
      ...(init.body !== undefined && { "Content-Type": "application/json" }),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}: ${await response.text()}`);
  }

  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
};

type TokenClaims = {
  roles?: { adminRoles?: { siteOwnerRoles?: { siteOwnerId: string }[] } };
};

// The M2M token names the site owner (the "Customer ID" in the portal) it was issued for,
// so the site does not have to be configured by hand.
const resolveSiteId = async () => {
  const token = await getAccessToken();
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as TokenClaims;
  const siteOwnerId = claims.roles?.adminRoles?.siteOwnerRoles?.[0]?.siteOwnerId;

  if (!siteOwnerId) {
    throw new Error("The API client is not assigned to a customer.");
  }

  const sites = await request<{ id: string }[]>(`/v8/site-owners/${siteOwnerId}/sites`);

  if (sites.length === 0) {
    throw new Error("The customer has no site.");
  }

  return sites[0].id;
};

const getSiteId = () => {
  cachedSiteId ??= resolveSiteId().catch((error) => {
    cachedSiteId = undefined;
    throw error;
  });
  return cachedSiteId;
};

export const useDoors = () => {
  return useCachedPromise(
    async () => {
      const siteId = await getSiteId();
      const components = await request<ResivoDevice[]>(`/v8/sites/${siteId}/components?scope=infrastructure`);
      // Only connected components can be unlocked remotely. An access manager also lists one
      // virtual component per door side, those are skipped because the access manager itself is the door.
      return components.filter((x) => x.isConnectedDevice && x.deviceType !== "accessManagerDoor");
    },
    [],
    {
      onError: (error) => {
        showFailureToast(error, { title: "Failed to load doors." });
      },
    },
  );
};

const accessLogDays = 3;

export const useAccessLogs = () => {
  return useCachedPromise(
    async () => {
      const siteId = await getSiteId();
      const from = DateTime.now().startOf("day").minus({ days: accessLogDays });

      let page = await request<AccessLogPage>(`/v8/sites/${siteId}/access-log/query`, {
        method: "POST",
        body: { timestamp: DateTime.now().toUTC().toISO(), pageSize: 200 },
      });
      const entries: AccessLogEntry[] = [...page.entries];

      // Pages go back in time, stop as soon as a page reaches entries older than the range.
      while (page.olderPageId && page.entries.length > 0 && DateTime.fromISO(entries.at(-1)!.timestamp) >= from) {
        page = await request<AccessLogPage>(`/v8/sites/${siteId}/access-log/pages/${page.olderPageId}`);
        entries.push(...page.entries);
      }

      return entries.filter((x) => DateTime.fromISO(x.timestamp) >= from);
    },
    [],
    {
      onError: (error) => {
        showFailureToast(error, { title: "Failed to load access logs." });
      },
    },
  );
};

export const unlock = async (device: ResivoDevice) => {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Unlocking ${device.displayName}...` });

  try {
    await request(`/v8/iot-devices/${device.id}/unlock`, { method: "POST", body: { notes: "Unlocked with Raycast" } });

    toast.style = Toast.Style.Success;
    toast.title = `${device.displayName} unlocked successfully!`;
  } catch (error) {
    await showFailureToast(error, { title: `Failed to unlock ${device.displayName}.` });
  }
};

export const setMode = async (device: ResivoDevice, mode: ResivoOperatingMode, onSuccess: () => void) => {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Setting mode for ${device.displayName}...` });

  try {
    // The update replaces the whole device configuration, so the current one is loaded and only the mode changed.
    const current = await request<ResivoDevice>(`/v8/iot-devices/${device.id}`);
    await request(`/v8/iot-devices/${device.id}`, {
      method: "PUT",
      body: { deviceConfiguration: { ...current.deviceConfiguration, operatingMode: { mode } } },
    });

    onSuccess();
    toast.style = Toast.Style.Success;
    toast.title = `Set mode '${getDoorModeTitle(mode)}' successfully!`;
  } catch (error) {
    await showFailureToast(error, { title: `Failed to set mode for ${device.displayName}.` });
  }
};
