import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";

const API_BASE_URL = "https://api.wpengineapi.com/v1";
const PAGE_SIZE = 100;

interface WpEngineAccount {
  id: string;
  name: string;
  nickname?: string;
}

interface WpEngineInstall {
  id: string;
  name: string;
  account: {
    id: string;
  };
  status?: string;
  cname?: string;
  primary_domain?: string | null;
  environment?: string | null;
  php_version?: string | null;
  wp_version?: string | null;
  is_multisite?: boolean;
}

interface PaginatedResponse<T> {
  count: number;
  next?: string | null;
  results: T[];
}

interface SitesData {
  installs: WpEngineInstall[];
  accountNames: Record<string, string>;
}

const ENVIRONMENT_COLORS: Record<string, Color> = {
  production: Color.Green,
  staging: Color.Orange,
  development: Color.Blue,
};

function getAuthorizationHeader({ apiUsername, apiPassword }: Preferences) {
  return `Basic ${Buffer.from(`${apiUsername}:${apiPassword}`).toString("base64")}`;
}

async function getErrorMessage(response: Response) {
  const responseText = await response.text();

  try {
    const body = JSON.parse(responseText) as { message?: string; error?: string };
    return body.message ?? body.error ?? responseText;
  } catch {
    return responseText;
  }
}

async function fetchPage<T>(path: string, offset: number, headers: Record<string, string>) {
  const response = await fetch(`${API_BASE_URL}${path}?limit=${PAGE_SIZE}&offset=${offset}`, { headers });

  if (response.status === 401) {
    throw new Error("WP Engine rejected the API credentials. Check the username and password in the preferences.");
  }
  if (!response.ok) {
    const reason = await getErrorMessage(response);
    throw new Error(`WP Engine API request failed (${response.status}): ${reason.slice(0, 300)}`);
  }

  return (await response.json()) as PaginatedResponse<T>;
}

async function fetchAll<T>(path: string, headers: Record<string, string>): Promise<T[]> {
  const firstPage = await fetchPage<T>(path, 0, headers);
  const offsets: number[] = [];

  for (let offset = PAGE_SIZE; offset < firstPage.count; offset += PAGE_SIZE) {
    offsets.push(offset);
  }

  const otherPages = await Promise.all(offsets.map((offset) => fetchPage<T>(path, offset, headers)));

  return [firstPage, ...otherPages].flatMap((page) => page.results);
}

async function fetchSites(preferences: Preferences): Promise<SitesData> {
  const headers = {
    Accept: "application/json",
    Authorization: getAuthorizationHeader(preferences),
  };
  const [installs, accounts] = await Promise.all([
    fetchAll<WpEngineInstall>("/installs", headers),
    fetchAll<WpEngineAccount>("/accounts", headers),
  ]);
  const accountNames = Object.fromEntries(accounts.map((account) => [account.id, account.nickname || account.name]));

  return { installs, accountNames };
}

async function requestCachePurge(installId: string, preferences: Preferences) {
  const response = await fetch(`${API_BASE_URL}/installs/${encodeURIComponent(installId)}/purge_cache`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: getAuthorizationHeader(preferences),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ type: "all" }),
  });

  if (response.status === 202) return;
  if (response.status === 401) {
    throw new Error("WP Engine rejected the API credentials. Check the username and password in the preferences.");
  }
  if (response.status === 403) {
    throw new Error("Your WP Engine credentials don't have permission to purge the cache for this installation.");
  }

  const reason = (await getErrorMessage(response)).trim().slice(0, 300);
  if (response.status === 429) {
    throw new Error(reason || "WP Engine limited cache purge requests for this installation. Try again later.");
  }
  throw new Error(
    `WP Engine couldn't accept the cache purge request (${response.status}).${reason ? ` ${reason}` : ""}`,
  );
}

function groupByAccount(installs: WpEngineInstall[], accountNames: Record<string, string>) {
  const sections = new Map<string, WpEngineInstall[]>();

  for (const install of installs) {
    const accountId = install.account.id;
    sections.set(accountId, [...(sections.get(accountId) ?? []), install]);
  }

  return [...sections.entries()]
    .map(([accountId, accountInstalls]) => ({
      accountId,
      accountName: accountNames[accountId] ?? accountId,
      installs: accountInstalls.sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.accountName.localeCompare(b.accountName));
}

function getWpEngineInstallUrl(installName: string) {
  return `https://my.wpengine.com/installs/${encodeURIComponent(installName)}`;
}

function getSshLogin(installName: string) {
  return `${installName}@${installName}.ssh.wpengine.net`;
}

function getAccessories(install: WpEngineInstall): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];

  if (install.is_multisite) {
    accessories.push({ icon: Icon.AppWindowGrid2x2, tooltip: "Multisite" });
  }
  if (install.wp_version || install.php_version) {
    accessories.push({
      text: [install.wp_version && `WP ${install.wp_version}`, install.php_version && `PHP ${install.php_version}`]
        .filter(Boolean)
        .join(" · "),
      tooltip: "WordPress / PHP version",
    });
  }
  if (install.environment) {
    accessories.push({
      tag: { value: install.environment, color: ENVIRONMENT_COLORS[install.environment] },
      tooltip: "Environment",
    });
  }
  if (install.status && install.status !== "active") {
    accessories.push({ tag: { value: install.status, color: Color.Red }, tooltip: "Status" });
  }

  return accessories;
}

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchSites, [preferences], {
    keepPreviousData: true,
  });
  const pendingPurges = useRef(new Set<string>());
  const installs = data?.installs;
  const sections = groupByAccount(installs ?? [], data?.accountNames ?? {});

  async function handleCachePurge(install: WpEngineInstall) {
    const pending = pendingPurges.current;
    if (pending.has(install.id)) return;
    pending.add(install.id);

    let toast: Toast | undefined;
    try {
      const confirmed = await confirmAlert({
        icon: Icon.Eraser,
        title: "Purge Cache?",
        message: `This will purge all caches for ${install.name}${install.environment ? ` (${install.environment})` : ""}.`,
        primaryAction: { title: "Purge Cache", style: Alert.ActionStyle.Destructive },
      });
      if (!confirmed) return;

      toast = await showToast({ style: Toast.Style.Animated, title: `Requesting Cache Purge for ${install.name}` });
      await requestCachePurge(install.id, preferences);
      toast.title = "Cache Purge Request Accepted";
      toast.message = `WP Engine will process the request for ${install.name} in the background.`;
      toast.style = Toast.Style.Success;
    } catch (error) {
      const title = `Couldn't Request Cache Purge for ${install.name}`;
      const message = error instanceof Error ? error.message : "An unexpected error occurred.";
      if (toast) {
        toast.title = title;
        toast.message = message;
        toast.style = Toast.Style.Failure;
      } else {
        await showToast({ style: Toast.Style.Failure, title, message });
      }
    } finally {
      pending.delete(install.id);
    }
  }

  if (error && !installs) {
    return (
      <List isLoading={isLoading}>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't Load WP Engine Sites"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.RotateClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action.Open title="Open API Access" target="https://my.wpengine.com/api_access" />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search by install, domain, account or environment">
      {!isLoading && installs?.length === 0 ? (
        <List.EmptyView
          icon={Icon.Globe}
          title="No Sites Found"
          description="No WP Engine installations are available for these API credentials."
        />
      ) : (
        sections.map((section) => (
          <List.Section key={section.accountId} title={section.accountName} subtitle={String(section.installs.length)}>
            {section.installs.map((install) => {
              const primaryDomain = install.primary_domain ?? undefined;
              const siteUrl = primaryDomain ? `https://${primaryDomain}` : undefined;
              const purgeCacheAction = (
                <Action
                  title="Purge Cache"
                  icon={Icon.Eraser}
                  style={Action.Style.Destructive}
                  onAction={() => handleCachePurge(install)}
                />
              );

              return (
                <List.Item
                  key={install.id}
                  icon={Icon.Globe}
                  title={install.name}
                  subtitle={primaryDomain}
                  keywords={[primaryDomain, install.cname, section.accountName, install.environment].filter(
                    (keyword): keyword is string => Boolean(keyword),
                  )}
                  accessories={getAccessories(install)}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section>
                        <Action.OpenInBrowser
                          title="Open WP Engine Installation"
                          url={getWpEngineInstallUrl(install.name)}
                        />
                        {siteUrl ? (
                          <Action.OpenInBrowser
                            title="Open Site"
                            icon={Icon.Globe}
                            url={siteUrl}
                            shortcut={Keyboard.Shortcut.Common.Open}
                          />
                        ) : null}
                        {siteUrl ? (
                          <Action.OpenInBrowser title="Open WP Admin" icon={Icon.Gear} url={`${siteUrl}/wp-admin/`} />
                        ) : null}
                        {siteUrl ? purgeCacheAction : null}
                      </ActionPanel.Section>
                      <ActionPanel.Section>
                        <Action.CopyToClipboard
                          title="Copy SSH Login"
                          content={getSshLogin(install.name)}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action.CopyToClipboard
                          title="Copy Install Name"
                          content={install.name}
                          shortcut={Keyboard.Shortcut.Common.CopyName}
                        />
                        {primaryDomain ? (
                          <Action.CopyToClipboard title="Copy Primary Domain" content={primaryDomain} />
                        ) : null}
                        {install.cname ? <Action.CopyToClipboard title="Copy CNAME" content={install.cname} /> : null}
                      </ActionPanel.Section>
                      {!siteUrl ? <ActionPanel.Section>{purgeCacheAction}</ActionPanel.Section> : null}
                      <ActionPanel.Section>
                        <Action
                          title="Refresh Sites"
                          icon={Icon.RotateClockwise}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                          onAction={revalidate}
                        />
                        <Action.Open title="Open API Access" target="https://my.wpengine.com/api_access" />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))
      )}
    </List>
  );
}
