import type { CloudSnapshot } from "./cloud-harnesses";
import {
  excerpt,
  responseText,
  previewSentences,
  trimPreview,
} from "./previews.ts";
import type { Session, Status } from "./status";

export interface DevinPreferences {
  devinApiKey?: string;
  devinOrganizationId?: string;
  devinUserId?: string;
}

interface Page<T> {
  items: T[];
  has_next_page?: boolean;
  end_cursor?: string | null;
}

interface DevinSession {
  session_id: string;
  url: string;
  title?: string | null;
  status: string;
  status_detail?: string | null;
  updated_at: number;
  is_archived?: boolean;
  structured_output?: { summary?: unknown } | null;
}

interface DevinMessage {
  source: "devin" | "user";
  message: string;
  created_at: number;
}

const detailStates: Record<
  string,
  [Status, string, Session["attentionKind"]?]
> = {
  working: ["working", "Devin is working"],
  waiting_for_user: ["attention", "Waiting for your input", "question"],
  waiting_for_approval: ["attention", "Waiting for your approval", "approval"],
  finished: ["completed", "Devin finished the task"],
};

function toSession(item: DevinSession): Session {
  const detail = item.status_detail ?? "";
  const [status, reason, attentionKind] =
    (item.status === "running" && Object.hasOwn(detailStates, detail)
      ? detailStates[detail]
      : undefined) ??
    (["new", "claimed", "running", "resuming"].includes(item.status)
      ? ["working", "Devin session is active"]
      : item.status === "exit"
        ? ["completed", "Devin session ended"]
        : item.status === "error" || detail === "error"
          ? ["error", "Devin reported an error"]
          : item.status === "suspended"
            ? [
                "idle",
                detail
                  ? `Suspended: ${detail.replaceAll("_", " ")}`
                  : "Suspended",
              ]
            : ["unknown", "Check this session in Devin"]);

  let openUrl = `https://app.devin.ai/sessions/${encodeURIComponent(item.session_id)}`;
  try {
    const url = new URL(item.url);
    if (
      url.origin === "https://app.devin.ai" &&
      url.pathname.startsWith("/sessions/")
    ) {
      openUrl = url.href;
    }
  } catch {
    // The session ID supplies the standard web URL if the API omits its link.
  }
  return {
    id: `devin:${item.session_id}`,
    sessionId: item.session_id,
    provider: "devin",
    title: item.title?.trim() || "Devin Cloud session",
    cwd: "",
    status,
    reason,
    attentionKind,
    updatedAt: item.updated_at,
    evidence: "Devin Cloud API",
    summary: excerpt(item.structured_output?.summary),
    latestResponse: responseText(item.structured_output?.summary),
    openUrl,
  };
}

function devinRequest(message: unknown, kind: "approval" | "question") {
  return trimPreview(
    previewSentences(message).findLast((sentence) => {
      if (
        /https?:\/\/|\bbearer\s+\S+|\b[\w-]*(?:token|secret|password|api[_ -]?key)[\w-]*\s*[:=]\s*\S+|\b(?:sk[-_]|cog_|gh[pousr]_)[A-Za-z0-9_-]{8,}/i.test(
          sentence,
        )
      )
        return false;
      if (kind === "question") return sentence.endsWith("?");
      return /^(?:please approve|approve\b|can you approve|could you approve|(?:i|we) need your (?:approval|permission))\b/i.test(
        sentence,
      );
    }) || "",
    140,
  );
}

class DevinError extends Error {}

function api(key: string, signal: AbortSignal) {
  return async <T>(path: string, query?: URLSearchParams): Promise<T> => {
    const url = new URL(path, "https://api.devin.ai");
    if (query) url.search = query.toString();
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      redirect: "error",
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      switch (response.status) {
        case 401:
          throw new DevinError(
            "Check the API key in Agent Sessions preferences.",
          );
        case 403:
          throw new DevinError(
            "The key needs ViewOrgSessions access to this organization.",
          );
        case 404:
          throw new DevinError(
            "Check the Devin organization ID and the key’s access.",
          );
        case 429:
          throw new DevinError(
            "Devin is rate limiting requests. Retrying shortly.",
          );
        default:
          throw new DevinError(
            `Session service returned HTTP ${response.status}.`,
          );
      }
    }
    return (await response.json()) as T;
  };
}

interface MessageProgress {
  updatedAt: number;
  summary: string;
  latestResponse?: string;
  lastWorkAt: number;
  cursor?: string;
  complete: boolean;
  requests: { question?: string; approval?: string };
}

class DevinMonitor {
  private preferences: Required<DevinPreferences>;
  private orgId?: string;
  private messages = new Map<string, MessageProgress>();
  private result: CloudSnapshot = { sessions: [] };
  private nextPoll = 0;
  private pending?: Promise<CloudSnapshot>;

  constructor(preferences: Required<DevinPreferences>) {
    this.preferences = preferences;
    this.orgId = preferences.devinOrganizationId || undefined;
  }

  refresh(): Promise<CloudSnapshot> {
    if (this.pending) return this.pending;
    if (Date.now() < this.nextPoll) return Promise.resolve(this.result);
    this.pending = this.read()
      .catch((error: unknown): CloudSnapshot => ({
        sessions: [],
        warning: `Devin Cloud: ${error instanceof DevinError ? error.message : "Could not reach the session API."}`,
      }))
      .then((result) => {
        this.result = result;
        this.nextPoll =
          Date.now() +
          (result.warning?.includes("rate limiting") ? 60_000 : 30_000);
        return result;
      })
      .finally(() => (this.pending = undefined));
    return this.pending;
  }

  private async read(): Promise<CloudSnapshot> {
    const checkedAt = Date.now() / 1000;
    const get = api(this.preferences.devinApiKey, AbortSignal.timeout(8_000));
    if (!this.orgId) {
      const identity = await get<{
        org_id?: string;
        devin_sessions_org_id?: string;
      }>("/v3/self");
      this.orgId = identity.devin_sessions_org_id || identity.org_id;
      if (!this.orgId)
        throw new DevinError(
          "Enter the Devin organization ID in Agent Sessions preferences.",
        );
    }

    const path = `/v3/organizations/${encodeURIComponent(this.orgId)}/sessions`;
    const query = new URLSearchParams({ first: "200", is_archived: "false" });
    if (this.preferences.devinUserId)
      query.set("user_ids", this.preferences.devinUserId);
    const byId = new Map<string, Session>();
    const cutoff = Date.now() / 1000 - 24 * 3600;
    let truncated = false;
    for (let page = 0; page < 5; page++) {
      const result = await get<Page<DevinSession>>(path, query);
      for (const item of result.items) {
        if (
          item.is_archived ||
          !item.session_id ||
          !Number.isFinite(item.updated_at)
        )
          continue;
        const session = toSession(item);
        if (
          session.updatedAt >= cutoff ||
          session.status === "attention" ||
          session.status === "working"
        ) {
          byId.set(session.id, session);
        }
      }
      truncated = Boolean(result.has_next_page);
      if (
        !truncated ||
        !result.end_cursor ||
        result.end_cursor === query.get("after")
      )
        break;
      query.set("after", result.end_cursor);
    }

    const recent = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    const live = recent.filter(
      ({ status }) => status === "working" || status === "attention",
    );
    const history = recent.filter(
      ({ status }) => status !== "working" && status !== "attention",
    );
    const sessions = [...live, ...history.slice(0, 40)];
    const selectedIds = new Set(sessions.map((item) => item.id));
    for (const id of this.messages.keys()) {
      if (!selectedIds.has(id)) this.messages.delete(id);
    }

    // Read at most one message page for each of six rows per poll.
    // Continue from its cursor on the next poll instead of rereading the chat.
    const needsMessages = sessions
      .filter((item) => {
        const progress = this.messages.get(item.id);
        return !progress?.complete || progress.updatedAt !== item.updatedAt;
      })
      .sort(
        (a, b) =>
          Number(b.status === "attention") - Number(a.status === "attention"),
      );
    const getMessages = api(
      this.preferences.devinApiKey,
      AbortSignal.timeout(4_000),
    );
    await Promise.allSettled(
      needsMessages.slice(0, 6).map(async (item) => {
        const progress = this.messages.get(item.id);
        const query = new URLSearchParams({ first: "200" });
        if (progress?.cursor) query.set("after", progress.cursor);
        const page = await getMessages<Page<DevinMessage>>(
          `${path}/${encodeURIComponent(item.sessionId)}/messages`,
          query,
        );
        const agentMessages = page.items.filter(
          ({ source }) => source === "devin",
        );
        const latest = agentMessages
          .toReversed()
          .map(({ message }) => excerpt(message))
          .find(Boolean);
        const lastMessage = page.items.at(-1);
        this.messages.set(item.id, {
          updatedAt: item.updatedAt,
          summary: latest || progress?.summary || "",
          latestResponse:
            responseText(agentMessages.at(-1)?.message) ||
            progress?.latestResponse,
          lastWorkAt: agentMessages.reduce(
            (last, { created_at }) =>
              Number.isFinite(created_at) ? Math.max(last, created_at) : last,
            progress?.lastWorkAt ?? 0,
          ),
          cursor: page.end_cursor || progress?.cursor,
          complete:
            !page.has_next_page ||
            !page.end_cursor ||
            page.end_cursor === progress?.cursor,
          requests:
            lastMessage?.source === "devin"
              ? {
                  question: devinRequest(lastMessage.message, "question"),
                  approval: devinRequest(lastMessage.message, "approval"),
                }
              : {},
        });
      }),
    );
    for (const item of sessions) {
      const progress = this.messages.get(item.id);
      if (progress) {
        item.summary ||= progress.summary;
        item.latestResponse = progress.latestResponse || item.latestResponse;
        item.lastWorkAt = progress.lastWorkAt;
        if (
          item.status === "attention" &&
          progress.complete &&
          progress.updatedAt === item.updatedAt &&
          (item.attentionKind === "question" ||
            item.attentionKind === "approval")
        ) {
          item.attentionDetail = progress.requests[item.attentionKind];
        }
      }
    }
    return {
      sessions,
      checkedAt,
      warning: truncated
        ? "Devin Cloud: Session history was capped at five pages. Set a Devin user ID to narrow it."
        : undefined,
    };
  }
}

let monitor: DevinMonitor | undefined;
let currentPreferences: Required<DevinPreferences> | undefined;

export function readDevin(
  preferences: DevinPreferences,
): Promise<CloudSnapshot> {
  const next = {
    devinApiKey: preferences.devinApiKey?.trim() || "",
    devinOrganizationId: preferences.devinOrganizationId?.trim() || "",
    devinUserId: preferences.devinUserId?.trim() || "",
  };
  if (
    !currentPreferences ||
    next.devinApiKey !== currentPreferences.devinApiKey ||
    next.devinOrganizationId !== currentPreferences.devinOrganizationId ||
    next.devinUserId !== currentPreferences.devinUserId
  ) {
    currentPreferences = next;
    monitor = next.devinApiKey ? new DevinMonitor(next) : undefined;
  }
  return monitor?.refresh() ?? Promise.resolve({ sessions: [] });
}
