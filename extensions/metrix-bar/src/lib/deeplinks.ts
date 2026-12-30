export const APP_URL = "metrixbar://open";
export const SETTINGS_GENERAL_URL = "metrixbar://settings/general";
export const AGENT_SETTINGS_URL = "metrixbar://settings/agent";
export const REGISTRIES_SETTINGS_URL = "metrixbar://settings/registries";
export const ACCOUNT_SETTINGS_URL = "metrixbar://settings/account";

export interface NamedDashboard {
  id: string;
  name?: string;
  title?: string;
}

export function isDashboardID(id: string): boolean {
  return id.length > 0 && id !== "." && id !== ".." && !/[/\\\0\uD800-\uDFFF]/u.test(id);
}

function isRegistrySlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug);
}

function isRegistryDashboardID(id: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]*$/u.test(id);
}

export function isSafeExternalURL(value?: string): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function dashboardDisplayName(dashboard: NamedDashboard): string {
  return dashboard.name?.trim() || dashboard.title?.trim() || dashboard.id;
}

export function dashboardURL(dashboard: { id: string; enabled: boolean }): string {
  if (!isDashboardID(dashboard.id)) {
    throw new Error("Invalid dashboard ID");
  }
  const route = dashboard.enabled ? "panel" : "open";
  return `metrixbar://${route}/${encodeURIComponent(dashboard.id)}`;
}

export function dashboardPanelURL(id: string): string {
  return dashboardURL({ id, enabled: true });
}

export function dashboardSettingsURL(id: string): string {
  return dashboardURL({ id, enabled: false });
}

export function registryInstallURL(entryId: string, registryId?: string): string | undefined {
  if (!isRegistryDashboardID(entryId)) return undefined;
  if (!registryId || registryId === "official") {
    return `metrixbar://install/${entryId}`;
  }
  if (!isRegistrySlug(registryId)) return undefined;
  return `metrixbar://install/${entryId}?registry=${registryId}`;
}
