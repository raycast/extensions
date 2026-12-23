import type { Preferences } from "./preferences";
import type { TaskFormValues } from "./task-form";

export interface Component {
  id: string;
  name: string;
  display: string;
}

export interface Sprint {
  id: string;
  name: string;
  status: string;
  startDate?: string;
  endDate?: string;
  uuid?: string;
  entityId?: string;
  uid?: string;
}

export interface Queue {
  id: string;
  key: string;
  name: string;
}

interface TrackerIssuePayload {
  summary: string;
  queue: string;
  description?: string;
  components: { id: string }[];
  sprint?: { id: string }[];
}

export class TrackerApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "TrackerApiError";
    this.status = status;
  }
}

export function createTrackerClient(preferences: Preferences) {
  const headers = createTrackerHeaders(preferences);

  return {
    headers,
    urls: {
      queue: buildTrackerApiUrl(preferences, `/v2/queues/${preferences.yandexQueue}`),
      components: buildTrackerApiUrl(preferences, `/v2/queues/${preferences.yandexQueue}/components`),
      sprints: preferences.yandexBoardId
        ? buildTrackerApiUrl(preferences, `/v3/boards/${preferences.yandexBoardId}/sprints`)
        : undefined,
      issues: buildTrackerApiUrl(preferences, "/v2/issues"),
    },
    async createIssue(values: TaskFormValues): Promise<{ key: string }> {
      const response = await fetch(buildTrackerApiUrl(preferences, "/v2/issues"), {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildCreateIssueBody(values, preferences.yandexQueue)),
      });

      if (!response.ok) {
        throw await parseTrackerErrorResponse(response);
      }

      return (await response.json()) as { key: string };
    },
  };
}

export function createTrackerHeaders(preferences: Preferences): HeadersInit {
  return {
    Authorization: `OAuth ${preferences.yandexToken}`,
    "X-Org-ID": preferences.yandexOrgId,
  };
}

export function buildTrackerApiUrl(preferences: Preferences, path: string): string {
  return `${preferences.yandexApiUrl}${path}`;
}

export function buildTrackerIssueUrl(baseUrl: string, issueKey: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/${issueKey}`;
}

export function buildCreateIssueBody(values: TaskFormValues, queue: string): TrackerIssuePayload {
  const body: TrackerIssuePayload = {
    summary: values.summary,
    queue,
    components: values.components
      .map((id) => toTrimmedString(id))
      .filter(Boolean)
      .map((id) => ({ id })),
  };

  if (values.description) {
    body.description = values.description;
  }

  if (values.sprint) {
    body.sprint = [{ id: values.sprint }];
  }

  return body;
}

export function filterActiveSprints(sprints: Sprint[]): Sprint[] {
  return sprints.filter((sprint) => sprint.status !== "archived" && sprint.status !== "completed");
}

export function getComponentValue(component: Component): string {
  return firstNonEmpty(component.id, component.name, component.display);
}

export function getComponentTitle(component: Component): string {
  return firstNonEmpty(component.name, component.display, component.id);
}

export function formatSprintDate(dateStr?: string): string {
  if (!dateStr) {
    return "";
  }

  const date = new Date(dateStr);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function getSprintFormValue(sprint: Sprint): string {
  return firstNonEmpty(sprint.uuid, sprint.entityId, sprint.uid, sprint.id);
}

export function getSprintApiId(sprint: Sprint): string {
  return firstNonEmpty(sprint.id, sprint.uid, sprint.uuid, sprint.entityId);
}

export async function parseTrackerErrorResponse(response: Response): Promise<TrackerApiError> {
  const contentType = response.headers.get("content-type") ?? "";
  const rawBody = await response.text();
  const parsedBody = parseErrorBody(rawBody, contentType);
  const details = extractErrorDetails(parsedBody) ?? rawBody.trim();
  const statusLabel = response.statusText || `HTTP ${response.status}`;
  const message = details ? `${statusLabel}: ${details}` : statusLabel;

  return new TrackerApiError(message, response.status);
}

function parseErrorBody(rawBody: string, contentType: string): unknown {
  if (!rawBody || !contentType.includes("application/json")) {
    return undefined;
  }

  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    return undefined;
  }
}

function extractErrorDetails(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value.trim() || undefined;
  }

  if (Array.isArray(value)) {
    const items = value.map((item) => extractErrorDetails(item)).filter(Boolean);
    return items.length > 0 ? items.join("; ") : undefined;
  }

  if (value && typeof value === "object") {
    const candidateKeys = ["message", "error", "description", "details", "errors", "errorMessages"];

    for (const key of candidateKeys) {
      if (key in value) {
        const details = extractErrorDetails((value as Record<string, unknown>)[key]);
        if (details) {
          return details;
        }
      }
    }

    const nestedValues = Object.values(value as Record<string, unknown>)
      .map((nestedValue) => extractErrorDetails(nestedValue))
      .filter(Boolean);

    return nestedValues.length > 0 ? nestedValues.join("; ") : undefined;
  }

  return undefined;
}

function firstNonEmpty(...values: Array<string | undefined>): string {
  return values.map((value) => toTrimmedString(value)).find(Boolean) ?? "";
}

function toTrimmedString(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number") {
    return String(value);
  }

  return "";
}
