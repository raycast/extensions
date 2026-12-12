import { Cache, Icon, Image, LocalStorage, OAuth } from "@raycast/api";

const SITE_URL = "https://logsninja.com";
const API_URL = "https://logsninja.com/api/v1/app";
const EMOJI_URL = "https://objects.logsninja.com/emojis";
const SITE_LOCALES = ["en", "fr", "es", "vi"];
const CHOSEN_KEY = "chosen-metrics";
const BROWSED_KEY = "browsed-project";
const SNAPSHOT_KEY = "widget-snapshot";
const cache = new Cache();

// Raycast shows at most 12 items in a widget.
export const MAX_METRICS = 12;

export type Project = { id: string; name: string };
export type Organization = { id: string; name: string; projects: Project[] };

export type Metric = {
  id: string;
  title: string;
  value: string | number | null;
  value_type: "number" | "currency" | "percent" | "text";
  currency: string | null;
  display_value?: string;
  emoji: string;
  emoji_image: string | null;
  updated_at: string | null;
};

export type ProjectRef = { orgId: string; projectId: string };

// One metric of the widget: the widget can mix metrics from several projects and organizations.
export type ChosenMetric = ProjectRef & { metricId: string; projectName: string };

export type WidgetItem = ChosenMetric & { metric: Metric };

export type ProjectData = { metrics: Metric[]; dashboardIds: string[] };

export class SignedOutError extends Error {
  constructor() {
    super("Not signed in");
  }
}

export const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "LogsNinja",
  providerIcon: "icon.png",
  description: "Connect your LogsNinja account to see your metrics. Raycast can only read them.",
  revocationEndpoint: `${API_URL}/auth/revoke`,
});

function siteLocale(): string {
  const language = Intl.DateTimeFormat().resolvedOptions().locale.split("-")[0];
  return SITE_LOCALES.includes(language) ? language : "en";
}

export function siteUrl(path: string): string {
  return `${SITE_URL}/${siteLocale()}${path}`;
}

export async function isSignedIn(): Promise<boolean> {
  return Boolean((await oauthClient.getTokens())?.accessToken);
}

// Opens the LogsNinja authorization page, then exchanges the code for a read-only session.
export async function signIn(): Promise<void> {
  const request = await oauthClient.authorizationRequest({
    endpoint: siteUrl("/my/raycast/authorize"),
    clientId: "raycast",
    scope: "read",
  });
  const { authorizationCode } = await oauthClient.authorize(request);
  const response = await fetch(`${API_URL}/auth/raycast/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ code: authorizationCode, code_verifier: request.codeVerifier }),
  });
  if (!response.ok) {
    throw new Error(await errorMessage(response));
  }
  const { token } = (await response.json()) as { token: string };
  await oauthClient.setTokens({ accessToken: token });
}

export async function signOut(): Promise<void> {
  await oauthClient.removeTokens();
  await LocalStorage.clear();
  cache.clear();
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) {
      return body.error;
    }
  } catch {
    // Not JSON: fall back to the status below.
  }
  return `LogsNinja answered with an error (${response.status})`;
}

class NotFoundError extends Error {}

async function apiGet<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const tokens = await oauthClient.getTokens();
  if (!tokens?.accessToken) {
    throw new SignedOutError();
  }
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${API_URL}${path}${query ? `?${query}` : ""}`, {
    headers: { Authorization: `Bearer ${tokens.accessToken}`, Accept: "application/json" },
  });
  // The session was revoked or expired on LogsNinja: forget it so the user can sign in again.
  if (response.status === 401) {
    await oauthClient.removeTokens();
    throw new SignedOutError();
  }
  if (response.status === 404) {
    throw new NotFoundError(await errorMessage(response));
  }
  if (!response.ok) {
    throw new Error(await errorMessage(response));
  }
  return (await response.json()) as T;
}

export async function getOrganizations(): Promise<Organization[]> {
  return (await apiGet<{ organizations: Organization[] }>("/orgs")).organizations;
}

export async function getProjectMetrics(orgId: string, projectId: string): Promise<Metric[]> {
  return (await apiGet<{ metrics: Metric[] }>("/metrics", { org_id: orgId, project_id: projectId })).metrics;
}

// The metrics on the project's dashboard, in their dashboard order.
export async function getDashboardMetricIds(orgId: string, projectId: string): Promise<string[]> {
  const { widgets } = await apiGet<{ widgets: { type: string; metric_id?: string }[] }>("/widgets", {
    org_id: orgId,
    project_id: projectId,
  });
  return widgets.filter((widget) => widget.type === "metric" && widget.metric_id).map((widget) => widget.metric_id!);
}

// Null until the user chooses: the widget then shows the first project's dashboard metrics.
export async function getChosenMetrics(): Promise<ChosenMetric[] | null> {
  const stored = await LocalStorage.getItem<string>(CHOSEN_KEY);
  return stored ? (JSON.parse(stored) as ChosenMetric[]) : null;
}

export async function saveChosenMetrics(chosen: ChosenMetric[]): Promise<void> {
  await LocalStorage.setItem(CHOSEN_KEY, JSON.stringify(chosen));
}

// The project Choose Metrics was last showing, so it opens on it again.
export async function getBrowsedProject(): Promise<ProjectRef | undefined> {
  const stored = await LocalStorage.getItem<string>(BROWSED_KEY);
  return stored ? (JSON.parse(stored) as ProjectRef) : undefined;
}

export async function saveBrowsedProject(project: ProjectRef): Promise<void> {
  await LocalStorage.setItem(BROWSED_KEY, JSON.stringify(project));
}

export function firstProject(organizations: Organization[]): (ProjectRef & { projectName: string }) | undefined {
  const organization = organizations.find((candidate) => candidate.projects.length > 0);
  return organization
    ? { orgId: organization.id, projectId: organization.projects[0].id, projectName: organization.projects[0].name }
    : undefined;
}

// A project's default choice: its dashboard metrics in their dashboard order, or its first metrics without any.
export function defaultChoice(project: ProjectRef & { projectName: string }, data: ProjectData): ChosenMetric[] {
  const ids = data.dashboardIds.filter((id) => data.metrics.some((metric) => metric.id === id));
  return (ids.length > 0 ? ids : data.metrics.map((metric) => metric.id))
    .slice(0, MAX_METRICS)
    .map((metricId) => ({ ...project, metricId }));
}

export async function getProjectData(project: ProjectRef): Promise<ProjectData> {
  const [metrics, dashboardIds] = await Promise.all([
    getProjectMetrics(project.orgId, project.projectId),
    getDashboardMetricIds(project.orgId, project.projectId),
  ]);
  return { metrics, dashboardIds };
}

// Several projects' metrics and dashboards, by project ID. Projects deleted, or no longer shared with this
// account, are left out.
export async function getProjectsData(projects: ProjectRef[]): Promise<Record<string, ProjectData>> {
  const entries = await Promise.all(
    projects.map(async (project) => {
      try {
        return [project.projectId, await getProjectData(project)] as const;
      } catch (error) {
        if (error instanceof NotFoundError) {
          return undefined;
        }
        throw error;
      }
    }),
  );
  return Object.fromEntries(entries.filter((entry) => entry !== undefined));
}

// Chosen metrics with their current values, in the chosen order. Deleted metrics are left out.
export function widgetItems(
  chosen: ChosenMetric[],
  metricsByProject: Record<string, Metric[] | undefined>,
): WidgetItem[] {
  return chosen
    .map((item) => ({
      ...item,
      metric: metricsByProject[item.projectId]?.find((metric) => metric.id === item.metricId),
    }))
    .filter((item): item is WidgetItem => item.metric !== undefined)
    .slice(0, MAX_METRICS);
}

export type WidgetData = { signedIn: false } | { signedIn: true; hasProject: boolean; items: WidgetItem[] };

// What the widget shows: the chosen metrics, one request per project, or the first project's dashboard metrics.
export async function loadWidgetData(): Promise<WidgetData> {
  if (!(await isSignedIn())) {
    return { signedIn: false };
  }
  try {
    const chosen = await getChosenMetrics();
    const projects = [...new Map((chosen ?? []).map((item) => [item.projectId, item])).values()];
    const metrics = await Promise.all(
      projects.map((project) =>
        getProjectMetrics(project.orgId, project.projectId).catch((error) => {
          // A project deleted or no longer shared with this account just drops out of the widget.
          if (error instanceof NotFoundError) {
            return undefined;
          }
          throw error;
        }),
      ),
    );
    // Without a choice, or when none of the chosen projects is reachable any more (another account signed
    // in, for example), the widget falls back to the first project's dashboard.
    if (chosen === null || (projects.length > 0 && metrics.every((list) => list === undefined))) {
      const project = firstProject(await getOrganizations());
      if (!project) {
        return { signedIn: true, hasProject: false, items: [] };
      }
      const data = await getProjectData(project);
      return {
        signedIn: true,
        hasProject: true,
        items: widgetItems(defaultChoice(project, data), { [project.projectId]: data.metrics }),
      };
    }
    const metricsByProject = Object.fromEntries(projects.map((project, index) => [project.projectId, metrics[index]]));
    return { signedIn: true, hasProject: true, items: widgetItems(chosen, metricsByProject) };
  } catch (error) {
    if (error instanceof SignedOutError) {
      return { signedIn: false };
    }
    throw error;
  }
}

// What the widget last showed, kept in the extension's cache so a new run can draw it at once. Choose
// Metrics writes it too, flagged fromCommand: that card is shown right away instead of after a refresh.
export type Snapshot = { items: WidgetItem[]; fromCommand: boolean; at: number };

export function readSnapshot(): Snapshot | undefined {
  const stored = cache.get(SNAPSHOT_KEY);
  return stored ? (JSON.parse(stored) as Snapshot) : undefined;
}

export function writeSnapshot(items: WidgetItem[], fromCommand: boolean, at = Date.now()): void {
  cache.set(SNAPSHOT_KEY, JSON.stringify({ items, fromCommand, at }));
}

export function clearSnapshot(): void {
  cache.remove(SNAPSHOT_KEY);
}

// Same thousands separator as the LogsNinja dashboard, keeping the value's own decimals: 584640 → 584'640.
export function formatNumber(value: string | number | null): string {
  if (value === null || value === "") {
    return "–";
  }
  const [integer, decimals] = String(value).split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return decimals !== undefined ? `${grouped}.${decimals}` : grouped;
}

export function formatValue(metric: Metric): string {
  switch (metric.value_type) {
    case "text":
      return metric.display_value ?? String(metric.value ?? "–");
    case "currency":
      return metric.currency ? `${formatNumber(metric.value)} ${metric.currency}` : formatNumber(metric.value);
    case "percent":
      return `${formatNumber(metric.value)} %`;
    default:
      return formatNumber(metric.value);
  }
}

export function updatedAgo(metric: Metric): string | undefined {
  if (!metric.updated_at) {
    return undefined;
  }
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(metric.updated_at)) / 60000));
  if (minutes < 1) {
    return "Updated just now";
  }
  if (minutes < 60) {
    return `Updated ${minutes} min ago`;
  }
  if (minutes < 48 * 60) {
    return `Updated ${Math.round(minutes / 60)} h ago`;
  }
  return `Updated ${Math.round(minutes / 1440)} days ago`;
}

// The transparent variant of the metric's emoji, as on the dashboard.
export function metricIcon(metric: Metric): Image.ImageLike {
  return metric.emoji_image ? `${EMOJI_URL}/${metric.emoji_image.replace(/\.png$/, "_alone.png")}` : Icon.BarChart;
}
