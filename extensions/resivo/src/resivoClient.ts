import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import { DateTime } from "luxon";
import { useEffect } from "react";
import { AccessLogEntry, AccessLogPage } from "./types/AccessLogEntry";
import { ResivoDevice, ResivoOperatingMode } from "./types/ResivoDevice";
import { ResivoSite } from "./types/ResivoSite";
import { getDoorMode, getDoorModeTitle } from "./utils/doorMode";

const baseUrl = "https://api.resivo.io";

let cachedToken: { clientId: string; value: string; expiresAt: number } | undefined;

const getAccessToken = async () => {
  const { clientId, clientSecret } = getPreferenceValues<Preferences>();

  if (cachedToken?.clientId === clientId && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }

  const response = await fetch(`${baseUrl}/oauth2/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret }),
  });

  if (!response.ok) {
    throw new Error(`Sign-in failed: ${response.status} ${await response.text()}`);
  }

  const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number };
  // Renew one minute early so a token never expires in the middle of a request.
  cachedToken = { clientId, value: access_token, expiresAt: Date.now() + (expires_in - 60) * 1000 };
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

// The M2M token names the site owners (the "Customer ID" in the portal) it was issued for,
// so the sites do not have to be configured by hand.
const loadSites = async (): Promise<ResivoSite[]> => {
  const token = await getAccessToken();
  const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as TokenClaims;
  const siteOwnerIds = claims.roles?.adminRoles?.siteOwnerRoles?.map((x) => x.siteOwnerId) ?? [];

  if (siteOwnerIds.length === 0) {
    throw new Error("The API client is not assigned to a customer.");
  }

  const sites = await Promise.all(siteOwnerIds.map((id) => request<ResivoSite[]>(`/v8/site-owners/${id}/sites`)));

  if (sites.flat().length === 0) {
    throw new Error("The customer has no site.");
  }

  // The response also contains contact details, only cache what the extension shows.
  return sites.flat().map(({ id, displayName }) => ({ id, displayName }));
};

// Every cached request takes the client ID as an argument, because the arguments are the cache key.
// Without it, data of the previous customer would still show up after switching the API credentials.
export const useSites = () => {
  const { clientId } = getPreferenceValues<Preferences>();
  const [selectedSiteId, selectSite] = useCachedState<string | undefined>(`selected-site-${clientId}`);

  const { data, isLoading, error, revalidate } = useCachedPromise(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    async (clientId: string) => loadSites(),
    [clientId],
    { failureToastOptions: { title: "Failed to load sites." } },
  );
  const sites = data ?? [];
  // Never fall back to another site, otherwise a door action could hit the wrong building. Only a
  // customer's single site is selected automatically. It is remembered, so that replacing it needs a new choice.
  const onlySite = !selectedSiteId && sites.length === 1 ? sites[0] : undefined;
  const activeSite = onlySite ?? sites.find((x) => x.id === selectedSiteId);

  useEffect(() => {
    if (onlySite) {
      selectSite(onlySite.id);
    }
  }, [onlySite?.id]);

  return { clientId, sites, activeSite, selectSite, isLoading, error, revalidate };
};

export const useDoors = (clientId: string, siteId: string | undefined) => {
  return useCachedPromise(
    async (_clientId: string, siteId: string) => {
      const components = await request<ResivoDevice[]>(`/v8/sites/${siteId}/components?scope=infrastructure`);
      // Only connected components can be unlocked remotely. An access manager also lists one
      // virtual component per door side, those are skipped because the access manager itself is the door.
      return components.filter((x) => x.isConnectedDevice && x.deviceType !== "accessManagerDoor");
    },
    [clientId, siteId ?? ""],
    { execute: !!siteId, failureToastOptions: { title: "Failed to load doors." } },
  );
};

const accessLogDays = 3;

export const useAccessLogs = (clientId: string, siteId: string | undefined) => {
  return useCachedPromise(
    async (_clientId: string, siteId: string) => {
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
    [clientId, siteId ?? ""],
    { execute: !!siteId, failureToastOptions: { title: "Failed to load access logs." } },
  );
};

export const unlock = async (device: ResivoDevice, site: ResivoSite) => {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Unlocking ${device.displayName}...`,
    message: site.displayName,
  });

  try {
    await request(`/v8/iot-devices/${device.id}/unlock`, { method: "POST", body: { notes: "Unlocked with Raycast" } });

    toast.style = Toast.Style.Success;
    toast.title = `${device.displayName} unlocked successfully!`;
  } catch (error) {
    await showFailureToast(error, { title: `Failed to unlock ${device.displayName}.` });
  }
};

export const setMode = async (
  device: ResivoDevice,
  site: ResivoSite,
  mode: ResivoOperatingMode,
  refreshDoors: () => void,
) => {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Setting mode for ${device.displayName}...`,
    message: site.displayName,
  });

  try {
    // The update replaces the whole device configuration, so the current one is loaded and only the mode changed.
    // The API has no version check for updates. Loading right before the update keeps the window for
    // overwriting a concurrent change small, and a mode that differs from the list is never overwritten.
    const current = await request<ResivoDevice>(`/v8/iot-devices/${device.id}`);

    if (getDoorMode(current) !== getDoorMode(device)) {
      refreshDoors();
      throw new Error(`The mode was changed to '${getDoorModeTitle(getDoorMode(current))}' in the meantime.`);
    }

    await request(`/v8/iot-devices/${device.id}`, {
      method: "PUT",
      body: {
        deviceConfiguration: {
          ...current.deviceConfiguration,
          operatingMode: { ...current.deviceConfiguration?.operatingMode, mode },
        },
      },
    });

    refreshDoors();
    toast.style = Toast.Style.Success;
    toast.title = `Set mode '${getDoorModeTitle(mode)}' successfully!`;
  } catch (error) {
    await showFailureToast(error, { title: `Failed to set mode for ${device.displayName}.` });
  }
};
