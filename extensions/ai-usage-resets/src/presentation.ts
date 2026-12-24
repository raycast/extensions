import { Color, Icon } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import { names, remaining, type Credit, type Meter, type Provider } from "./model.mts";
import type { Clock } from "./shared";

export const hue = (id: Provider) => (id === "codex" ? "#41C7A0" : "#F39870");
export const mark = (id: Provider) => ({
  source: id === "codex" ? Icon.Terminal : Icon.Sun,
  tintColor: hue(id),
});
export const label = (id: Provider) => (id === "codex" ? "ChatGPT/Codex" : names[id]);

export function meterLabel(m: Meter, c: Clock) {
  const { ends, zone, p, now } = c;
  const time = ends ? zone.stamp(m.end) : remaining(m.end, now, p.timeFormat);
  const tooltip =
    names[m.provider] +
    " · " +
    m.name +
    " · " +
    m.used +
    "% used\n" +
    "Resets " +
    zone.stamp(m.end) +
    " " +
    zone.label(m.end) +
    "\n" +
    (m.stale ? "Last success " : "Checked ") +
    zone.stamp(m.at);
  return { time, tooltip };
}
export function describe(credit: Credit, c: Clock, precise = false) {
  const { now, p, zone, ends } = c;
  const { end, status, provider, count } = credit;
  const name = label(provider);
  const source = provider === "claude" ? "Saved deadline. Clear it after use." : "Read-only Codex report.";
  if (status === "none") return { text: "None left", hint: "No full reset available" };
  if (status === "unknown") return { text: "Unknown", hint: "Availability was not reported. Refresh to check again." };
  if (status === "invalid") return { text: "Check date", hint: "Enter an ISO date with a timezone in settings." };
  if (status === "expired") return { text: "Expired", hint: "The saved deadline has passed." };
  if (!end) return { text: count + " available", hint: "No expiry time reported" };
  const detail = zone.stamp(end) + " " + zone.label(end);
  return {
    text: ends ? zone.stamp(end) : remaining(end, now, p.timeFormat, precise),
    hint: name + " · " + (count && count > 1 ? count + " available · earliest " : "") + detail + " · " + source,
  };
}
export function ring(m: Meter) {
  if (m.stale) return { source: Icon.Clock, tintColor: Color.SecondaryText };
  return getProgressIcon(m.used / 100, hue(m.provider));
}
