import type { CloudSnapshot } from "./cloud-harnesses";
import { excerpt, responseText } from "./previews.ts";
import type { Session, Status } from "./status";

export interface LinearPreferences {
  linearApiKey?: string;
}

interface LinearSession {
  id: string;
  status: string;
  summary: string | null;
  updatedAt: string;
  endedAt: string | null;
  url: string | null;
  appUser: { name: string };
  creator: { id: string } | null;
  externalLinks?: { url: string }[];
  activities: { nodes: { content: { type: string; body?: string } }[] };
}

interface LinearPage {
  data?: {
    viewer: { id: string };
    organization: { urlKey: string };
    agentSessions: {
      nodes: LinearSession[];
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  };
  errors?: unknown[];
}

const query = `
  query AgentSessions($after: String) {
    viewer { id }
    organization { urlKey }
    agentSessions(first: 30, after: $after, orderBy: updatedAt) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id status summary updatedAt endedAt url
        externalLinks { url }
        appUser { name }
        creator { id }
        activities(first: 6) {
          nodes {
            content {
              ... on AgentActivityResponseContent { type body }
              ... on AgentActivityElicitationContent { type body }
              ... on AgentActivityErrorContent { type body }
            }
          }
        }
      }
    }
  }
`;

const states = new Map<string, [Status, string]>([
  ["pending", ["working", "Waiting to start"]],
  ["active", ["working", "Linear is working"]],
  ["stopping", ["working", "Linear is stopping"]],
  ["awaitingInput", ["attention", "Waiting for your input"]],
  ["complete", ["completed", "Response ready"]],
  ["error", ["error", "Linear reported an error"]],
  ["stale", ["idle", "No recent response from the agent"]],
]);

const linearAgentNames = new Set([
  "linear",
  "linear agent",
  "linear code",
  "linear coding agent",
]);

function sessionUrl(item: LinearSession, workspace: string) {
  if (item.url) {
    try {
      if (new URL(item.url).origin === "https://linear.app") return item.url;
    } catch {
      // Use the Workbench link below if Linear omitted a usable issue link.
    }
  }
  return `https://linear.app/${encodeURIComponent(workspace)}/workbench/${encodeURIComponent(item.id)}`;
}

function toSession(
  item: LinearSession,
  workspace: string,
  now: number,
): Session | undefined {
  const [status, reason] = states.get(item.status) ?? [
    "unknown",
    "Check this session in Linear",
  ];
  const updatedAt = Date.parse(item.updatedAt) / 1000;
  if (
    !Number.isFinite(updatedAt) ||
    (status !== "attention" && status !== "working" && updatedAt < now - 86_400)
  )
    return;
  const message = (type: string) =>
    item.activities.nodes
      .filter(({ content }) => content?.type === type)
      .map(({ content }) => excerpt(content.body))
      .find(Boolean);
  const endedAt = item.endedAt ? Date.parse(item.endedAt) / 1000 : 0;
  return {
    id: `linear:${item.id}`,
    sessionId: item.id,
    provider: "linear",
    linearSessionId: item.id,
    origin: "linear-code",
    originUrl: sessionUrl(item, workspace),
    title: item.summary?.trim() || "Linear Coding Agent session",
    cwd: "",
    status,
    reason: (status === "error" && message("error")) || reason,
    updatedAt,
    lastWorkAt: (status === "completed" && endedAt) || updatedAt,
    evidence: "Linear API",
    summary: message("response") ?? "",
    latestResponse: responseText(
      item.activities.nodes.find(
        ({ content }) => content?.type === "response" && content.body,
      )?.content.body,
    ),
    links: item.externalLinks?.map(({ url }) => url),
    ...(status === "attention"
      ? {
          attentionKind: "question" as const,
          attentionDetail: message("elicitation"),
        }
      : {}),
  };
}

async function fetchSessions(key: string): Promise<CloudSnapshot> {
  const now = Date.now() / 1000;
  const sessions = new Map<string, Session>();
  let after: string | null = null;
  let truncated = false;
  const signal = AbortSignal.timeout(8_000);
  try {
    for (let page = 0; page < 3; page++) {
      const response = await fetch("https://api.linear.app/graphql", {
        method: "POST",
        headers: { Authorization: key, "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables: { after } }),
        redirect: "error",
        signal,
      });
      const { data, errors } = (await response.json()) as LinearPage;
      if (!response.ok || errors?.length || !data?.agentSessions) {
        return {
          sessions: [],
          warning: "Linear: Check that the API key can read agent sessions.",
        };
      }
      const { nodes, pageInfo } = data.agentSessions;
      for (const item of nodes) {
        if (
          item.creator?.id !== data.viewer.id ||
          !linearAgentNames.has(item.appUser.name.toLowerCase())
        )
          continue;
        const session = toSession(item, data.organization.urlKey, now);
        if (session) sessions.set(session.id, session);
      }
      truncated = pageInfo.hasNextPage;
      if (!truncated || !pageInfo.endCursor || pageInfo.endCursor === after)
        break;
      after = pageInfo.endCursor;
    }
    const byActivity = [...sessions.values()].sort(
      (a, b) => b.updatedAt - a.updatedAt,
    );
    let history = 0;
    return {
      sessions: byActivity.filter(
        ({ status }) =>
          status === "working" || status === "attention" || ++history <= 40,
      ),
      checkedAt: now,
      ...(truncated
        ? {
            warning:
              "Linear: More sessions available beyond the first three pages.",
          }
        : {}),
    };
  } catch {
    return {
      sessions: [],
      warning: "Linear: Could not refresh cloud sessions.",
    };
  }
}

let cached:
  { key: string; expires: number; result: Promise<CloudSnapshot> } | undefined;

export function readLinear({
  linearApiKey,
}: LinearPreferences): Promise<CloudSnapshot> {
  const key = linearApiKey?.trim();
  if (!key) {
    cached = undefined;
    return Promise.resolve({ sessions: [] });
  }
  if (key !== cached?.key || Date.now() >= cached.expires) {
    cached = { key, expires: Date.now() + 30_000, result: fetchSessions(key) };
  }
  return cached.result;
}
