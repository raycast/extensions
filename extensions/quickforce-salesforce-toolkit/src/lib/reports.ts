import { getConnection } from "./sfdx";
import { TimeoutError, withTimeout } from "./utils";

/**
 * Pinned Report: run a Salesforce report through the Analytics REST API and turn its totals into stats.
 * Running a report is read-only (it counts towards the org's analytics usage, nothing else).
 */

// Widget runs must finish within 30 s: connect (<= 8 s) + report run (<= 15 s) in series.
const CONNECT_TIMEOUT_MS = 8000;
const REPORT_TIMEOUT_MS = 15000;

/** Stats cards show at most four items at full width; narrower cards drop the rest. */
export const MAX_REPORT_STATS = 4;
/** When the report is grouped, totals keep at most this many slots so the top groups get the rest. */
const MAX_TOTALS_WHEN_GROUPED = 2;
/** Labels for values at or above this size are shortened, such as "$1,234,567" → "$1.2M" or "$70,983.00" → "$71K". */
const SHORTEN_FROM = 10000;
const COPY_MAX_GROUPS = 10;

const REPORT_ID = /^00O[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?$/;

export type ReportRef = { kind: "blank" } | { kind: "invalid" } | { kind: "ok"; id: string };

function isReportId(value: string): boolean {
  return REPORT_ID.test(value);
}

/**
 * Read the widget's "report" preference: a bare report ID (15 or 18 characters, starting 00O),
 * a Lightning report URL (`/lightning/r/Report/<id>/view`, with or without a query string),
 * or a Classic report URL (`https://x.my.salesforce.com/<id>`).
 */
export function parseReportRef(input: string | undefined): ReportRef {
  const value = input?.trim() ?? "";
  if (!value) return { kind: "blank" };
  if (isReportId(value)) return { kind: "ok", id: value };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return { kind: "invalid" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { kind: "invalid" };

  const segments = url.pathname.split("/").filter(Boolean);
  let candidate: string | undefined;
  if (
    segments.length >= 4 &&
    segments[0].toLowerCase() === "lightning" &&
    segments[1] === "r" &&
    segments[2].toLowerCase() === "report"
  ) {
    candidate = segments[3];
  } else if (segments.length >= 1) {
    // Classic: https://x.my.salesforce.com/00O...
    candidate = segments[0];
  }
  return candidate && isReportId(candidate) ? { kind: "ok", id: candidate } : { kind: "invalid" };
}

/** The report's Lightning page, for openOrgToPage(target, "custom", path). */
export function reportLightningPath(reportId: string): string {
  if (!isReportId(reportId)) throw new Error("Invalid report ID");
  return `/lightning/r/Report/${reportId}/view`;
}

export const REPORTS_HOME_PATH = "/lightning/o/Report/home";

export type ReportErrorKind = "forbidden" | "not-found" | "timeout";

/** A failure about the report itself, as opposed to the org or the network. */
export class ReportError extends Error {
  /** The org target the report ran against, so an error card can still offer to open it. */
  target?: string;

  constructor(
    public kind: ReportErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "ReportError";
  }
}

/** Map an Analytics API error to a ReportError, or undefined to let the generic widget errors handle it. */
export function classifyReportError(error: unknown): ReportErrorKind | undefined {
  if (error instanceof TimeoutError) return "timeout";
  const code = String((error as { errorCode?: unknown } | undefined)?.errorCode ?? "");
  const message = error instanceof Error ? error.message : String(error);
  if (/^(FORBIDDEN|INSUFFICIENT_ACCESS)/i.test(code)) return "forbidden";
  if (/^(NOT_FOUND|INVALID_ID_FIELD|INVALID_ID|ERROR_HTTP_404)$/i.test(code)) return "not-found";
  // Salesforce stops synchronous report runs that take too long.
  if (code && /time(d)?\s?out|too long/i.test(`${code} ${message}`)) return "timeout";
  return undefined;
}

// --- Analytics API response (only the parts read here) ---

interface AggregateCell {
  label?: string | null;
  value?: unknown;
}

interface GroupingValue {
  key: string;
  label?: string | null;
  value?: unknown;
}

export interface ReportRunResponse {
  reportMetadata: {
    id?: string;
    name?: string;
    reportFormat?: string;
    aggregates?: string[];
    groupingsDown?: { name: string }[];
  };
  reportExtendedMetadata?: {
    aggregateColumnInfo?: Record<string, { label?: string; dataType?: string }>;
    groupingColumnInfo?: Record<string, { label?: string }>;
  };
  factMap?: Record<string, { aggregates?: AggregateCell[] }>;
  groupingsDown?: { groupings?: GroupingValue[] };
}

// --- Stats ---

export interface ReportStat {
  /** Stable item id: "total-<aggregate>" or "group-<grouping key>". */
  id: string;
  kind: "total" | "group";
  /** Aggregate label for totals ("Sum of Amount"), group label for groups ("Prospecting"). */
  title: string;
  /** The value as shown, possibly shortened. */
  value: string;
  /** Salesforce's own formatted label, unshortened. */
  fullValue: string;
  /** Hover text, such as "Sum of Amount · Stage" for a group. */
  tooltip?: string;
  /** For groups of a sum or record count: the group's share of the grand total, 0 to 1. */
  fraction?: number;
}

export interface ReportSummary {
  id: string;
  name: string;
  format: string;
  /** All grand totals, most important first. */
  totals: ReportStat[];
  /** First-level groups, largest first by the primary aggregate. Empty for tabular or ungrouped reports. */
  groups: ReportStat[];
  /** Label of the first down-grouping column, such as "Stage". */
  groupingLabel?: string;
  /** What the card shows: totals then top groups, at most MAX_REPORT_STATS. */
  stats: ReportStat[];
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Whether a group's share of the grand total means anything for this aggregate (sums and counts add up). */
function isAdditive(aggregate: string): boolean {
  return aggregate === "RowCount" || aggregate.startsWith("s!");
}

/**
 * Shorten a formatted number label such as "$1,234,567.89" to "$1.2M", whatever the locale's separators,
 * by replacing only the number inside it. Returns the label unchanged unless it's safe:
 * exactly one run of digits, whose leading digits are the value's whole part.
 */
export function shortenNumberLabel(label: string, value: unknown, locale?: string): string {
  const num = numberOrUndefined(value);
  if (num === undefined || Math.abs(num) < SHORTEN_FROM) return label;
  const runs = label.match(/\d(?:[\d.,'\u00a0\u202f ]*\d)?/g);
  if (!runs || runs.length !== 1) return label;
  const run = runs[0];
  const digits = run.replace(/\D/g, "");
  const whole = Math.trunc(Math.abs(num)).toString();
  if (!digits.startsWith(whole) || digits.length - whole.length > 6) return label;
  let compact: string;
  try {
    compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(Math.abs(num));
  } catch {
    return label;
  }
  return label.replace(run, compact);
}

function cellLabel(cell: AggregateCell | undefined): string {
  const label = cell?.label?.trim();
  return label ? label : "–";
}

/** Order the grand totals: Salesforce's own order (the report's summary columns), Record Count last. */
function orderAggregates(aggregates: string[]): number[] {
  const indexes = aggregates.map((_, i) => i);
  if (aggregates.length < 2) return indexes;
  return [
    ...indexes.filter((i) => aggregates[i] !== "RowCount"),
    ...indexes.filter((i) => aggregates[i] === "RowCount"),
  ];
}

/** Turn a report run into the stats a card shows. Pure: no network. */
export function reportToSummary(response: ReportRunResponse, fallbackId: string, locale?: string): ReportSummary {
  const meta = response.reportMetadata ?? {};
  const aggregateInfo = response.reportExtendedMetadata?.aggregateColumnInfo ?? {};
  const aggregates = meta.aggregates ?? [];
  const factMap = response.factMap ?? {};
  const grand = factMap["T!T"]?.aggregates ?? [];

  const aggregateLabel = (key: string) => aggregateInfo[key]?.label || (key === "RowCount" ? "Record Count" : key);

  const order = orderAggregates(aggregates).filter((i) => grand[i] !== undefined);
  const totals: ReportStat[] = order.map((i) => {
    const key = aggregates[i];
    const fullValue = cellLabel(grand[i]);
    const value = shortenNumberLabel(fullValue, grand[i]?.value, locale);
    return {
      id: `total-${key}`,
      kind: "total",
      title: aggregateLabel(key),
      value,
      fullValue,
      tooltip: value !== fullValue ? fullValue : undefined,
    };
  });

  // First-level down-groupings (summary and matrix reports). Ranked by the primary aggregate.
  const groupingName = meta.groupingsDown?.[0]?.name;
  const groupingLabel = groupingName
    ? response.reportExtendedMetadata?.groupingColumnInfo?.[groupingName]?.label || undefined
    : undefined;
  const primary = order[0];
  let groups: ReportStat[] = [];
  if (primary !== undefined) {
    const primaryKey = aggregates[primary];
    const primaryTotal = numberOrUndefined(grand[primary]?.value);
    const ranked = (response.groupingsDown?.groupings ?? [])
      .map((group) => {
        const cell = factMap[`${group.key}!T`]?.aggregates?.[primary];
        return { group, cell, num: numberOrUndefined(cell?.value) };
      })
      .filter((g) => g.cell !== undefined)
      .sort((a, b) => (b.num ?? -Infinity) - (a.num ?? -Infinity));
    groups = ranked.map(({ group, cell, num }) => {
      const fullValue = cellLabel(cell);
      const value = shortenNumberLabel(fullValue, cell?.value, locale);
      const fraction =
        isAdditive(primaryKey) && primaryTotal && primaryTotal > 0 && num !== undefined && num >= 0
          ? Math.min(1, num / primaryTotal)
          : undefined;
      return {
        id: `group-${group.key}`,
        kind: "group",
        title: group.label?.trim() || "(blank)",
        value,
        fullValue,
        tooltip: [aggregateLabel(primaryKey), groupingLabel, value !== fullValue ? fullValue : undefined]
          .filter(Boolean)
          .join(" · "),
        fraction,
      };
    });
  }

  // Totals first, but leave room for the top groups when there are any.
  const reservedTotals = Math.min(totals.length, groups.length ? MAX_TOTALS_WHEN_GROUPED : MAX_REPORT_STATS);
  const groupCount = Math.min(groups.length, MAX_REPORT_STATS - reservedTotals);
  const totalCount = Math.min(totals.length, MAX_REPORT_STATS - groupCount);
  const stats = [...totals.slice(0, totalCount), ...groups.slice(0, groupCount)];

  return {
    id: meta.id && isReportId(meta.id) ? meta.id : fallbackId,
    name: meta.name?.trim() || "Report",
    format: meta.reportFormat ?? "",
    totals,
    groups,
    groupingLabel,
    stats,
  };
}

/** Plain-text totals for the clipboard, with Salesforce's full labels. */
export function reportTotalsText(summary: ReportSummary, title = summary.name): string {
  const lines = [title, ...summary.totals.map((t) => `${t.title}: ${t.fullValue}`)];
  if (summary.groups.length) {
    lines.push("", `By ${summary.groupingLabel ?? "group"}:`);
    lines.push(...summary.groups.slice(0, COPY_MAX_GROUPS).map((g) => `${g.title}: ${g.fullValue}`));
  }
  return lines.join("\n");
}

/** Run the report (totals only, no detail rows) and summarize it. Throws ReportError for report-level failures. */
export async function runReportSummary(target: string, reportId: string): Promise<ReportSummary> {
  if (!isReportId(reportId)) throw new ReportError("not-found", "That isn't a report ID");
  const conn = await withTimeout(getConnection(target), CONNECT_TIMEOUT_MS, "Connecting to the org");
  try {
    const response = await withTimeout(
      conn.request<ReportRunResponse>(`/analytics/reports/${reportId}?includeDetails=false`),
      REPORT_TIMEOUT_MS,
      "Running the report",
    );
    return reportToSummary(response, reportId);
  } catch (error) {
    const kind = classifyReportError(error);
    if (kind) throw new ReportError(kind, error instanceof Error ? error.message : String(error));
    throw error;
  }
}
