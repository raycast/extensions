import { Color } from "@raycast/api";
import { ring } from "./look";
import { Limit, Limits } from "./types";
import { formatHours } from "./vitals";

/** The share a limit has left, from either figure Vitals gives. */
export function leftPercent(limit: Limit): number {
  if (limit.left_percent !== undefined) return limit.left_percent;
  if (limit.used_percent !== undefined) return 100 - limit.used_percent;
  return 100;
}

/** Green with plenty left, orange when it is getting short, red when nearly gone. */
export function leftColor(left: number): Color {
  if (left <= 10) return Color.Red;
  if (left <= 30) return Color.Orange;
  return Color.Green;
}

/** The figure shown: what is left, or what is used if the person chose that in Vitals. */
export function shownFigure(limit: Limit, shows?: string): string {
  return shows === "used" ? `${limit.used_percent ?? 100 - leftPercent(limit)}% used` : `${leftPercent(limit)}% left`;
}

export function resetText(limit: Limit): string | undefined {
  if (limit.resets_in_hours === undefined) return undefined;
  return `resets in ${formatHours(limit.resets_in_hours)}`;
}

export function paceText(limit: Limit): string | undefined {
  if (limit.pace === "runs_out")
    return limit.runs_out_in_hours !== undefined
      ? `runs out in ${formatHours(limit.runs_out_in_hours)}`
      : "runs out before the reset";
  if (limit.pace === "on_pace")
    return limit.spare_at_reset_percent !== undefined ? `on pace, ${limit.spare_at_reset_percent}% spare` : "on pace";
  return undefined;
}

/** An exact ring of the figure shown (what is left, or what is used), coloured by what is left. */
export function ringIcon(limit: Limit, shows?: string) {
  const left = leftPercent(limit);
  return ring((shows === "used" ? 100 - left : left) / 100, leftColor(left));
}

/** The limit furthest gone, for the menu bar's title. */
export function leadText(data?: Limits): string {
  const lead = data?.lead;
  if (!lead) return "";
  const left = lead.left_percent ?? (lead.used_percent !== undefined ? 100 - lead.used_percent : undefined);
  return left === undefined ? lead.tool : `${lead.tool} ${data?.shows === "used" ? `${100 - left}% used` : `${left}%`}`;
}
