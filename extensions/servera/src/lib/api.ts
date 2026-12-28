import { createHash } from "node:crypto";
import { getPreferenceValues } from "@raycast/api";
import { baseUrl, deploymentRow, inTurns, lasting, serviceRow, type DeploymentRow, type ServiceRow } from "./model";
import type { CanvasService, Deployment, LogLine, Project } from "./types";

export class ServeraError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** Where a person allows what the token may not do alone. */
    readonly approvalUrl?: string,
  ) {
    super(message);
    this.name = "ServeraError";
  }
}

function connection(): { base: string; token: string } {
  const { url, token } = getPreferenceValues<Preferences>();
  try {
    return { base: baseUrl(url), token: token.trim() };
  } catch {
    throw new ServeraError(`"${url}" is not an address. Check the Servera URL in the extension's settings.`);
  }
}

export const base = (): string => connection().base;

/** Names the installation and the token in a cache key, so that one never shows what another saw. */
export function identity(): string {
  const { url, token } = getPreferenceValues<Preferences>();
  return createHash("sha256").update(`${url}\n${token}`).digest("hex").slice(0, 16);
}

type Options = { method?: "GET" | "POST"; query?: Record<string, string>; signal?: AbortSignal };

async function request<T>(path: string, { method = "GET", query = {}, signal }: Options = {}): Promise<T> {
  const { base, token } = connection();
  const url = new URL(`/api/v1${path}`, base);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

  const timeout = AbortSignal.timeout(20_000);
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ServeraError(
      timeout.aborted
        ? `${url.host} did not answer in 20 seconds.`
        : `Cannot reach ${url.host}. Check the Servera URL.`,
    );
  }

  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    throw new ServeraError(`${url.host} did not answer as Servera does. Check the Servera URL.`, response.status);
  }
  if (response.ok) return body as T;

  const problem = body as { error?: string; code?: string; approval?: { url?: string } } | undefined;
  if (response.status === 401) {
    throw new ServeraError("Servera does not accept the API token. It may have ended or been revoked.", 401);
  }
  if (problem?.code === "needs_approval") {
    throw new ServeraError("Servera asks a person to allow this first.", response.status, problem.approval?.url);
  }
  throw new ServeraError(problem?.error || `Servera answered with ${response.status}.`, response.status);
}

export const listProjects = (signal?: AbortSignal) => request<Project[]>("/projects", { signal });

/** Every service in every environment, those of pull requests aside. */
export async function listServices(signal?: AbortSignal): Promise<ServiceRow[]> {
  const projects = await listProjects(signal);
  const places = projects.flatMap((project) => lasting(project).map((environment) => ({ project, environment })));
  const rows = await inTurns(places, 6, async ({ project, environment }) => {
    try {
      const canvas = await request<{ services: CanvasService[] | null }>(`/projects/${project.id}/canvas`, {
        query: { environment: environment.id },
        signal,
      });
      return (canvas.services ?? []).map((item) => serviceRow(project, environment, item));
    } catch (error) {
      // Deleted between the two requests.
      if (error instanceof ServeraError && error.status === 404) return [];
      throw error;
    }
  });
  return rows.flat();
}

export async function listDeployments(
  service: Pick<ServiceRow, "id" | "environmentId">,
  signal?: AbortSignal,
): Promise<DeploymentRow[]> {
  const deployments = await request<Deployment[]>(`/services/${service.id}/deployments`, {
    query: { environment: service.environmentId },
    signal,
  });
  return deployments.map(deploymentRow);
}

/** The lines of a service, newest first. */
export async function listLogs(
  service: Pick<ServiceRow, "id" | "projectId" | "environmentId">,
  { search, since }: { search: string; since: string },
  signal?: AbortSignal,
): Promise<LogLine[]> {
  const page = await request<{ entries: LogLine[] | null }>(`/projects/${service.projectId}/logs`, {
    query: { environment: service.environmentId, services: service.id, q: search, from: since, limit: "200" },
    signal,
  });
  return (page.entries ?? []).sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts) || b.id - a.id);
}

export const deployService = (service: Pick<ServiceRow, "id" | "environmentId">) =>
  request<Deployment>(`/services/${service.id}/deployments`, {
    method: "POST",
    query: { environment: service.environmentId },
  });

export const redeploy = (id: string) => request<Deployment>(`/deployments/${id}/redeploy`, { method: "POST" });

export const restart = (id: string) => request<void>(`/deployments/${id}/restart`, { method: "POST" });

export async function cancelDeployment(id: string, inProgress: (status: string) => boolean): Promise<void> {
  // The same request takes a deployment offline once it serves, and the list may be a few seconds old.
  const { deployment } = await request<{ deployment: Deployment }>(`/deployments/${id}`);
  if (!inProgress(deployment.status)) throw new ServeraError("This deployment is no longer on its way.");
  await request<void>(`/deployments/${id}/cancel`, { method: "POST" });
}
