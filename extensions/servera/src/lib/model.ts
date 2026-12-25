import type { CanvasService, Deployment, Environment, Project, ServiceState } from "./types";

export type Tone = "success" | "warning" | "danger" | "neutral";
export type Word = { label: string; tone: Tone };

// Servera's own words for states (internal/words/words.json in servera-build/servera).
const serviceWords: Record<string, Word> = {
  none: { label: "Not deployed", tone: "neutral" },
  online: { label: "Online", tone: "success" },
  scheduled: { label: "Scheduled", tone: "success" },
  idle: { label: "Idle", tone: "neutral" },
  asleep: { label: "Asleep", tone: "neutral" },
  down: { label: "Down", tone: "danger" },
  stopped: { label: "Stopped", tone: "neutral" },
  unknown: { label: "Cannot reach", tone: "neutral" },
};

const deploymentWords: Record<string, Word> = {
  waiting: { label: "Waiting for Checks", tone: "warning" },
  moving: { label: "Moving", tone: "warning" },
  queued: { label: "Queued", tone: "warning" },
  building: { label: "Building", tone: "warning" },
  deploying: { label: "Deploying", tone: "warning" },
  active: { label: "Live", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  crashed: { label: "Crashed", tone: "danger" },
  removed: { label: "Removed", tone: "neutral" },
  cancelled: { label: "Canceled", tone: "neutral" },
  skipped: { label: "Skipped", tone: "neutral" },
};

export const deploymentWord = (status: string): Word => deploymentWords[status] ?? { label: status, tone: "neutral" };

/** What a newer deployment is doing while one is on its way, and else how the service is. */
export const serviceWord = (state: ServiceState): Word =>
  state.doing ? deploymentWord(state.doing) : (serviceWords[state.is] ?? { label: state.is, tone: "neutral" });

/** What its newest deployment came to, when the one before it still serves. */
export function lastDeployment(state: ServiceState): Word | undefined {
  if (state.doing) return undefined;
  if (state.lastHeld) return { label: "last deployment was held back", tone: "warning" };
  if (state.lastFailed) return { label: "last deployment failed", tone: "danger" };
  return undefined;
}

export const isInProgress = (status: string): boolean =>
  ["waiting", "moving", "queued", "building", "deploying"].includes(status);

/** The address without a path, so that a link copied from the dashboard works too. */
export function baseUrl(typed: string): string {
  const text = typed.trim();
  const scheme = /^localhost(:|\/|$)/i.test(text) ? "http" : "https";
  const url = new URL(/^https?:\/\//i.test(text) ? text : `${scheme}://${text}`);
  return url.origin;
}

/** What a list keeps of a service: enough to show and find it, and nothing else in Raycast's cache. */
export interface ServiceRow {
  id: string;
  name: string;
  kind: string;
  template: string;
  projectId: string;
  projectName: string;
  environmentId: string;
  environmentName: string;
  state: ServiceState;
  changes: number;
  hostnames: string[];
  deployments: DeploymentRow[];
}

export interface DeploymentRow {
  id: string;
  title: string;
  status: string;
  detail: string;
  createdAt: string;
  branch: string;
  commit: string;
}

export function deploymentRow(d: Deployment): DeploymentRow {
  const { message, commit, image, repo, branch } = d.source;
  const sha = commit?.slice(0, 7) ?? "";
  return {
    id: d.id,
    title: message?.split("\n")[0] || (sha && `Commit ${sha}`) || image || d.image || repo || "Deployment",
    status: d.status,
    detail: d.statusDetail,
    createdAt: d.createdAt,
    branch: branch ?? "",
    commit: sha,
  };
}

const newestFirst = (a: DeploymentRow, b: DeploymentRow) => Date.parse(b.createdAt) - Date.parse(a.createdAt);

export function serviceRow(project: Project, environment: Environment, item: CanvasService): ServiceRow {
  const known = [item.next, item.failed, item.deployment].filter((d) => !!d);
  return {
    id: item.service.id,
    name: item.service.name,
    kind: item.service.kind,
    template: item.service.template,
    projectId: project.id,
    projectName: project.name,
    environmentId: environment.id,
    environmentName: environment.name,
    state: item.state,
    changes: item.changes,
    hostnames: (item.domains ?? []).filter((d) => d.status === "active").map((d) => d.hostname),
    deployments: [...new Map(known.map((d) => [d.id, deploymentRow(d)])).values()].sort(newestFirst),
  };
}

export type RecentDeployment = { service: ServiceRow; deployment: DeploymentRow };

export const recentDeployments = (services: ServiceRow[]): RecentDeployment[] =>
  services
    .flatMap((service) => service.deployments.map((deployment) => ({ service, deployment })))
    .sort((a, b) => newestFirst(a.deployment, b.deployment));

/** The environments a list shows: not those of pull requests, which come and go. */
export const lasting = (project: Project): Environment[] => (project.environments ?? []).filter((e) => !e.preview);

export type Place = { projectId: string; environmentId: string; serviceId?: string; tab?: string; deployment?: string };

/** The page of a project, a service or a deployment in the dashboard. */
export function dashboardUrl(base: string, { projectId, environmentId, serviceId, tab, deployment }: Place): string {
  const url = new URL(`/projects/${projectId}`, base);
  url.searchParams.set("env", environmentId);
  if (serviceId) url.searchParams.set("service", serviceId);
  if (tab) url.searchParams.set("tab", tab);
  if (deployment) url.searchParams.set("deployment", deployment);
  return url.href;
}

/** A service's own address. Only a local installation serves its names (*.localhost) without a certificate. */
export function siteUrl(base: string, hostname: string): string {
  const { protocol } = new URL(base);
  return `${hostname.endsWith(".localhost") ? protocol : "https:"}//${hostname}`;
}

export interface EnvironmentStatus {
  projectId: string;
  projectName: string;
  environmentId: string;
  environmentName: string;
  down: number;
  lastFailed: number;
  deploying: number;
}

/** The environments with something to say, those that are down first. */
export const environmentStatuses = (projects: Project[]): EnvironmentStatus[] =>
  projects
    .flatMap((project) =>
      lasting(project).map((e) => ({
        projectId: project.id,
        projectName: project.name,
        environmentId: e.id,
        environmentName: e.name,
        down: e.failing,
        lastFailed: e.lastFailed,
        deploying: e.deploying,
      })),
    )
    .filter((e) => e.down || e.lastFailed || e.deploying)
    .sort((a, b) => b.down - a.down || b.lastFailed - a.lastFailed || a.projectName.localeCompare(b.projectName));

/** Runs at most `limit` at once, so that many projects do not become as many requests in one moment. */
export async function inTurns<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
