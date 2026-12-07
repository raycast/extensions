import { createHash } from "node:crypto";

export const families = [
  "connection",
  "git",
  "policy",
  "identity",
  "graph",
  "build",
  "checks",
  "release",
  "environment",
] as const;
export type Family = (typeof families)[number];
export type Route = "core" | "identity" | "release";

export type EventKind =
  | "direct"
  | "group"
  | "approval"
  | "permission"
  | "intervention"
  | "cancellation"
  | "failed"
  | "succeeded"
  | "canceled";

export interface Prefs {
  platform: string;
  organization: string;
  baseUrl?: string;
  project: string;
  prOnlyProjects?: string;
  repository?: string;
  pat: string;
  refreshMinutes?: string;
  apiVersions?: string;
  notifyDirect?: boolean;
  notifyGroup?: boolean;
  notifyApproval?: boolean;
  notifyPermission?: boolean;
  notifyIntervention?: boolean;
  notifyCancellation?: boolean;
  notifyFailed?: boolean;
  notifySucceeded?: boolean;
  notifyCanceled?: boolean;
}

export type Config = Omit<ReturnType<typeof configure>, "pat">;

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export class UserError extends Error {}

export function segment(value: string | number) {
  const text = String(value);
  if (
    !text ||
    /^[.]{1,2}$/.test(text) ||
    /[\\/]/u.test(text) ||
    [...text].some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  ) {
    throw new UserError("A configured name or Azure DevOps identifier is not a valid URL segment.");
  }
  return encodeURIComponent(text);
}

export function configure(prefs: Prefs) {
  const platform = prefs.platform;
  const organization = prefs.organization.trim();
  const project = prefs.project.trim();
  const pat = prefs.pat.trim();
  if (!organization || !project || !pat) throw new UserError("Set the organization or collection, project, and PAT.");
  segment(project);
  const extraProjects = new Map<string, string>();
  for (const entry of prefs.prOnlyProjects?.split(",") ?? []) {
    const name = entry.trim();
    if (!name || name.toLowerCase() === project.toLowerCase()) continue;
    segment(name);
    extraProjects.set(name.toLowerCase(), name);
  }
  const prOnlyProjects = [...extraProjects.values()];
  const org = segment(organization);
  let core: string;
  let identity: string;
  let release: string;
  if (platform === "services") {
    if (prefs.baseUrl?.trim()) throw new UserError("Clear Server Base URL when using Azure DevOps Services.");
    core = `https://dev.azure.com/${org}`;
    identity = `https://vssps.dev.azure.com/${org}`;
    release = `https://vsrm.dev.azure.com/${org}`;
  } else if (platform === "server") {
    let base: URL;
    try {
      base = new URL(prefs.baseUrl?.trim() ?? "");
    } catch {
      throw new UserError("Enter the Azure DevOps Server HTTPS installation URL before the collection.");
    }
    if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) {
      throw new UserError("Server Base URL must use HTTPS without credentials, a query, or a fragment.");
    }
    core = `${base.href.replace(/\/+$/u, "")}/${org}`;
    identity = release = core;
  } else {
    throw new UserError("Choose Azure DevOps Services or Server in Extension Preferences.");
  }
  if ([core, project, prefs.prOnlyProjects, prefs.repository].some((value) => value?.includes(pat))) {
    throw new UserError("Enter the PAT only in the Personal Access Token preference.");
  }
  const overrides: Partial<Record<Family, string>> = {};
  for (const entry of prefs.apiVersions?.trim().split(",") ?? []) {
    if (!entry.trim()) continue;
    const [key, value, extra] = entry.trim().split("=");
    const family = families.find((candidate) => candidate === key);
    if (!family || extra !== undefined || !/^\d+\.\d+(?:-preview(?:\.\d+)?)?$/u.test(value ?? "")) {
      throw new UserError("API overrides must use family=version syntax, for example build=7.0,release=7.0.");
    }
    overrides[family] = value;
  }
  const notifications: Record<EventKind, boolean> = {
    direct: prefs.notifyDirect ?? true,
    group: prefs.notifyGroup ?? true,
    approval: prefs.notifyApproval ?? true,
    permission: prefs.notifyPermission ?? true,
    intervention: prefs.notifyIntervention ?? true,
    cancellation: prefs.notifyCancellation ?? true,
    failed: prefs.notifyFailed ?? true,
    succeeded: prefs.notifySucceeded ?? false,
    canceled: prefs.notifyCanceled ?? false,
  };
  const minutes = Number(prefs.refreshMinutes ?? "10");
  if (![1, 5, 10, 20, 30, 60].includes(minutes)) throw new UserError("Choose a supported refresh interval.");
  const scope = digest(JSON.stringify([platform, core, project.toLowerCase()]));
  return {
    platform,
    hosts: { core, identity, release },
    project,
    projectRoot: `${core}/${segment(project)}`,
    prOnlyProjects,
    scope,
    snapshotScope: extraProjects.size ? digest(JSON.stringify([scope, [...extraProjects.keys()].sort()])) : scope,
    pat,
    overrides,
    notifications,
    refreshMs: minutes * 60_000,
  };
}
