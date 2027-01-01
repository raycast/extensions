// Links into the dashboard of an account's cell, and into a WordPress site.

import type { Account } from "./accounts";
import type { Site } from "./api/types";

type HasHost = Pick<Account, "host">;

const sitePath = (account: HasHost, siteId: string) => `${account.host}/sites/${encodeURIComponent(siteId)}`;

export function dashboardUrl(account: HasHost): string {
  return `${account.host}/dashboard`;
}

/** The site's dashboard: the API gives it; built from the host for a bare reference. */
export function siteDashboardUrl(
  account: HasHost,
  site: Pick<Site, "id"> & Partial<Pick<Site, "dashboard_url">>,
): string {
  return site.dashboard_url ?? `${sitePath(account, site.id)}/dashboard`;
}

export function siteBackupsUrl(account: HasHost, siteId: string): string {
  return `${sitePath(account, siteId)}/backups`;
}

/** The site's Updates page, where vulnerabilities are shown next to each component. */
export function siteUpdatesUrl(account: HasHost, siteId: string): string {
  return `${sitePath(account, siteId)}/updates`;
}

export function jobsUrl(account: HasHost): string {
  return `${account.host}/jobs`;
}

/** Settings > API tokens. */
export function apiTokensUrl(account: HasHost): string {
  return `${account.host}/settings/api-tokens`;
}

/** Settings > Billing, for an action refused on the Free plan. */
export function billingUrl(account: HasHost): string {
  return `${account.host}/settings/billing`;
}

/** Settings > Storage, for a backup refused for want of a destination. */
export function storageUrl(account: HasHost): string {
  return `${account.host}/settings/storage`;
}

export function wpAdminUrl(site: Pick<Site, "url"> & Partial<Pick<Site, "admin_url">>): string {
  if (site.admin_url) return site.admin_url;
  return new URL("wp-admin/", site.url.endsWith("/") ? site.url : `${site.url}/`).toString();
}

/** The address without scheme or trailing slash: atelier-nord.example */
export function displayDomain(site: Pick<Site, "url">): string {
  try {
    const url = new URL(site.url);
    const path = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
    return `${url.host}${path}`;
  } catch {
    return site.url;
  }
}
