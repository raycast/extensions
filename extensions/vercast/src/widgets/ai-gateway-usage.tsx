import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  LocalStorage,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { FetchHeaders, parseVercelResponse } from "../vercel";
import type { AIGatewayLogItem, Team } from "../types";

type GatewayUsage = { requests: number; cost: number; tokens: number; dashboardUrl: string };
const GATEWAY_LOGS_URL = "https://vercel.com/api/ai/gateway-inference-requests";

async function gatewayDashboardUrl(teamId: string): Promise<string> {
  const slugKey = `teamSlug:${teamId}`;
  try {
    let slug = await LocalStorage.getItem<string>(slugKey);
    if (!slug) {
      const response = await fetch("https://api.vercel.com/v1/teams", {
        headers: FetchHeaders,
        signal: AbortSignal.timeout(5_000),
      });
      const { teams } = await parseVercelResponse<{ teams: Team[] }>(response);
      slug = teams.find((team) => team.id === teamId)?.slug;
      if (slug) await LocalStorage.setItem(slugKey, slug);
    }
    if (slug) return `https://vercel.com/${slug}/~/ai-gateway`;
  } catch {
    // A dashboard link lookup must not prevent loading usage for the stored team ID.
  }
  return "https://vercel.com/ai-gateway";
}

async function fetchGatewayUsage(): Promise<GatewayUsage> {
  if (!getPreferenceValues<Preferences>().accessToken) {
    throw new Error("Add a Vercel access token in extension preferences");
  }
  const teamId = await LocalStorage.getItem<string>("selectedTeamId");
  if (!teamId) throw new Error("Select a Vercel team from Search Deployments or Search AI Gateway Logs");
  const dashboardUrl = gatewayDashboardUrl(teamId);

  const endTime = new Date();
  const startTime = new Date(endTime.getTime() - 12 * 60 * 60 * 1000);
  const format = (date: Date) => date.toISOString().replace("T", " ").slice(0, 19);
  const params = new URLSearchParams({
    ownerId: teamId,
    startTime: format(startTime),
    endTime: format(endTime),
    limit: "1000",
    sortBy: "timestamp",
    sortDir: "DESC",
  });
  const signal = AbortSignal.timeout(20_000);
  let requests = 0;
  let cost = 0;
  let tokens = 0;
  // Keep the same time window and follow the server cursor, even on short pages.
  // Reject broken cursor chains instead of displaying partial or duplicated totals.
  const seenCursors = new Set<string>();
  for (let page = 0; page < 100; page++) {
    const response = await fetch(`${GATEWAY_LOGS_URL}?${params}`, { headers: FetchHeaders, signal });
    const payload = await parseVercelResponse<{
      data: AIGatewayLogItem[];
      pageInfo?: { nextCursor?: string | null; hasMore?: boolean; hasNextPage?: boolean };
    }>(response);
    if (!Array.isArray(payload.data)) throw new Error("AI Gateway returned an unexpected usage response");
    const logs = payload.data;
    requests += logs.length;
    cost += logs.reduce((sum, log) => sum + (Number.isFinite(log.cost) ? log.cost : 0), 0);
    tokens += logs.reduce((sum, log) => sum + (log.inputTokens || 0) + (log.outputTokens || 0), 0);
    const pageInfo = payload.pageInfo;
    if (!pageInfo && logs.length) throw new Error("AI Gateway did not return pagination metadata");
    const cursor = pageInfo?.nextCursor;
    if (cursor === null || cursor === undefined || cursor === "") {
      if (pageInfo?.hasMore || pageInfo?.hasNextPage) throw new Error("AI Gateway did not return the next cursor");
      return { requests, cost, tokens, dashboardUrl: await dashboardUrl };
    }
    if (typeof cursor !== "string" || seenCursors.has(cursor)) {
      throw new Error("AI Gateway returned an invalid pagination cursor");
    }
    seenCursors.add(cursor);
    params.set("cursor", cursor);
  }
  throw new Error("Too many AI Gateway requests to calculate complete usage; open the dashboard for totals");
}

export default function AIGatewayUsageWidget() {
  const {
    data: cachedData,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchGatewayUsage, [], { onError: () => {} });
  const data = error ? undefined : cachedData;
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open AI Gateway" url={data?.dashboardUrl ?? "https://vercel.com/ai-gateway"} />
          <Action
            title="Open AI Gateway Logs / Switch Team"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "search-ai-gateway-logs", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "AI Gateway usage unavailable" : "AI Gateway usage"}
        subtitle={error?.message ?? "Usage from the last 12 hours"}
      />
      {data && (
        <>
          <Widget.Stats.Item title="Requests · 12h" value={data.requests.toLocaleString()} />
          <Widget.Stats.Item title="Tokens · 12h" value={data.tokens.toLocaleString()} />
          <Widget.Stats.Item title="Spend · 12h" value={`$${data.cost.toFixed(4)}`} />
        </>
      )}
    </Widget.Stats>
  );
}
