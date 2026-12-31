import { getLocalUsage, inRange } from "../utils/local-report";
import { validateDateFormat } from "../utils/date-validator";

type Input = {
  /** Start date in YYYYMMDD format */
  since?: string;
  /** End date in YYYYMMDD format */
  until?: string;
  /** Sort order */
  order?: "desc" | "asc";
  /** Show per-model cost breakdown */
  breakdown?: boolean;
};

/**
 * Get detailed session-by-session Claude Code usage statistics
 * @param input - Optional input parameters for filtering and formatting
 * @returns Session usage data with individual session details
 * @throws Error when Claude Code's logs cannot be read
 */
export default async function getSessionUsage(input?: Input): Promise<{
  sessions: Array<{
    sessionId: string;
    totalCost: number;
    totalTokens: number;
    inputTokens: number;
    outputTokens: number;
    cacheCreationTokens: number;
    cacheReadTokens: number;
    modelName: string;
    date?: string;
  }>;
  sessionCount: number;
}> {
  if (input?.since) validateDateFormat(input.since, "Since");
  if (input?.until) validateDateFormat(input.until, "Until");
  const sessions = inRange(
    (await getLocalUsage()).sessions,
    (session) => (session.lastActivity ?? "").slice(0, 10),
    input?.since,
    input?.until,
  ).sort((a, b) => ((a.lastActivity ?? "") < (b.lastActivity ?? "") ? 1 : -1) * (input?.order === "asc" ? -1 : 1));

  return {
    sessions: sessions.map((session) => ({
      sessionId: session.sessionId,
      totalCost: session.totalCost,
      totalTokens: session.totalTokens,
      inputTokens: session.inputTokens,
      outputTokens: session.outputTokens,
      cacheCreationTokens: session.cacheCreationTokens,
      cacheReadTokens: session.cacheReadTokens,
      modelName: session.modelsUsed[0] || "unknown",
      date: session.lastActivity,
    })),
    sessionCount: sessions.length,
  };
}
