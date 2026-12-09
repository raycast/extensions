import { formatCost } from "./billing.ts";
import type { RequestSummary, SessionStats } from "./conversation.ts";

export type MetadataRow = Readonly<{ title: string; text: string }>;

function coverage(text: string, count: number, attempts: number): string {
  return count > 0 && count < attempts
    ? `${text} · ${count}/${attempts}`
    : text;
}

/** The latest attempt and settled session totals are deliberately separate. */
export function usageRows(
  request: RequestSummary | undefined,
  stats: SessionStats,
) {
  const pending = !request || request.status === "streaming";
  const unknown = pending ? "Pending…" : "Unavailable";
  const tokens = (value: number) => value.toLocaleString();
  const usage = request?.usage;
  const requestRows: MetadataRow[] = [
    {
      title: "Latest request",
      text: request
        ? `${request.model}${request.status === "error" ? " · Failed" : request.status === "stopped" ? " · Stopped" : ""}`
        : "Preparing…",
    },
    {
      title: "Tokens",
      text: usage
        ? `${tokens(usage.total)} total · ${tokens(usage.input)} in / ${tokens(usage.output)} out`
        : unknown,
    },
    {
      title: "Estimated cost",
      text: request?.estimatedCost
        ? formatCost(request.estimatedCost)
        : unknown,
    },
  ];
  const sessionRows: MetadataRow[] = [
    {
      title: "Session tokens",
      text: stats.reported
        ? coverage(stats.total.toLocaleString(), stats.reported, stats.requests)
        : stats.requests
          ? "Unavailable"
          : "—",
    },
    {
      title: "Session cost (est.)",
      text: stats.priced
        ? coverage(
            formatCost(stats.estimatedCost),
            stats.priced,
            stats.requests,
          )
        : stats.requests
          ? "Unavailable"
          : "—",
    },
  ];
  return { requestRows, sessionRows };
}
