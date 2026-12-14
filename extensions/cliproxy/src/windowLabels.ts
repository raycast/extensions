/**
 * Display formatting and ordering for quota window labels.
 * Raw `QuotaWindow.label` values remain unchanged as canonical keys for history storage.
 */

const WEEKLY_RE = /^(weekly|week|7[\s-]?d(ays?)?)(\s+limit)?(\s+remaining)?$/i;
const FIVE_HOUR_RE = /^(5[\s-]?h(ours?)?|five[\s-]?hours?)(\s+limit)?(\s+remaining)?$/i;
const DAILY_RE = /^(daily|day)(\s+limit)?(\s+remaining)?$/i;
const MONTHLY_RE = /^(monthly|month)(\s+limit)?(\s+remaining)?$/i;

/** Normalizes a single bucket/window name (without group prefix) to a concise label like "7d" or "5h". */
export function normalizeBucketLabel(raw: string): string {
  const trimmed = raw.trim();
  if (WEEKLY_RE.test(trimmed)) return "7d";
  if (FIVE_HOUR_RE.test(trimmed)) return "5h";
  if (DAILY_RE.test(trimmed)) return "Daily";
  if (MONTHLY_RE.test(trimmed)) return "Monthly";
  const weeklyScoped = trimmed.match(/^weekly\s+(.+)$/i);
  if (weeklyScoped) return `7d ${weeklyScoped[1]}`;
  const stripped = trimmed
    .replace(/\s+limit\s+remaining$/i, "")
    .replace(/\s+remaining$/i, "")
    .trim();
  return stripped || trimmed;
}

/**
 * Normalizes a quota group name for display.
 * Generic "Gemini Models" is omitted so primary Antigravity windows read simply as "7d" / "5h";
 * other groups drop trailing "models" and compact "A and B" into "A/B" (e.g. "Claude/GPT").
 */
function normalizeGroupLabel(group: string): string {
  const trimmed = group.trim();
  if (/^gemini(\s+models?)?$/i.test(trimmed)) return "";
  const compact = trimmed
    .replace(/\s+models?$/i, "")
    .replace(/\s+and\s+/gi, "/")
    .trim();
  return compact || trimmed;
}

/** Display label for details, overview headers, tooltips, and menus (e.g. "7d", "5h", "Claude/GPT 7d"). */
export function displayWindowLabel(label: string): string {
  const parts = label.split(" / ");
  if (parts.length === 1) return normalizeBucketLabel(label);
  const group = normalizeGroupLabel(parts.slice(0, -1).join(" / "));
  const suffix = normalizeBucketLabel(parts.at(-1)!);
  return group ? `${group} ${suffix}` : suffix;
}

/**
 * Compact label for inline list accessories and overview rows (e.g. "7d", "5h", "Opus", "Claude/GPT 7d").
 * Drops the group prefix when no other window in `allLabels` shares the same normalized suffix.
 */
export function shortWindowLabel(label: string, allLabels: string[] = []): string {
  const parts = label.split(" / ");
  const suffix = normalizeBucketLabel(parts.at(-1)!);
  if (parts.length === 1) {
    if (suffix === "Monthly") return "Month";
    if (suffix.startsWith("7d ")) return suffix.slice(3);
    return suffix;
  }
  const shortSuffix = suffix === "Monthly" ? "Month" : suffix;
  const group = normalizeGroupLabel(parts.slice(0, -1).join(" / "));
  if (!group) return shortSuffix;
  const shared = allLabels.some(
    (other) => other !== label && normalizeBucketLabel(other.split(" / ").at(-1)!) === suffix,
  );
  if (!shared) return shortSuffix;
  return `${group} ${shortSuffix}`;
}

function labelGroup(label: string): string {
  const parts = label.split(" / ");
  return parts.length > 1 ? parts.slice(0, -1).join(" / ") : "";
}

/** Sort rank within a group: 7d (weekly) first, then 5h, then everything else in original order. */
export function windowRank(label: string): number {
  const suffix = normalizeBucketLabel(label.split(" / ").at(-1)!);
  if (suffix === "7d") return 0;
  if (suffix === "5h") return 1;
  return 2;
}

/**
 * Keeps grouped windows together (Gemini groups first, then other groups in first-seen order),
 * and within each group orders 7d first, 5h second, and other windows in original order.
 */
export function orderWindows<T extends { label: string }>(windows: T[]): T[] {
  const groupOrder = new Map<string, number>();
  for (const w of windows) {
    const group = labelGroup(w.label);
    if (!groupOrder.has(group)) groupOrder.set(group, groupOrder.size);
  }
  const groupPriority = (group: string) => (/^gemini\b/i.test(group) ? 0 : 1);
  return [...windows].sort((a, b) => {
    const groupA = labelGroup(a.label);
    const groupB = labelGroup(b.label);
    const priorityDiff = groupPriority(groupA) - groupPriority(groupB);
    if (priorityDiff !== 0) return priorityDiff;
    const groupDiff = groupOrder.get(groupA)! - groupOrder.get(groupB)!;
    return groupDiff !== 0 ? groupDiff : windowRank(a.label) - windowRank(b.label);
  });
}

/** Same group-preserving 7d-then-5h ordering for raw window labels. */
export function orderLabels(labels: string[]): string[] {
  return orderWindows(labels.map((label) => ({ label }))).map((w) => w.label);
}
