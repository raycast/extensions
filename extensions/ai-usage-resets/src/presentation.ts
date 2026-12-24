import { Color, Icon, environment } from "@raycast/api";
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
export function describe(credit: Credit, c: Clock) {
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
    text: ends ? zone.stamp(end) : remaining(end, now, p.timeFormat, true),
    hint: name + " · " + (count && count > 1 ? count + " available · earliest " : "") + detail + " · " + source,
  };
}
export function ring(m: Meter) {
  if (m.stale) return { source: Icon.Clock, tintColor: Color.SecondaryText };
  const track = environment.appearance === "dark" ? "#74777D" : "#CBCCD2";
  const arc = m.used
    ? '<circle transform="rotate(-90 10 10)" stroke="' +
      hue(m.provider) +
      '" stroke-dasharray="' +
      0.471239 * m.used +
      ' 48" stroke-width="3" stroke-linecap="round" cx="10" cy="10" r="7.5" fill="none"/>'
    : "";
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 20 20"><circle fill="none" cx="10" cy="10" r="7.5" stroke-width="3" stroke="' +
    track +
    '"/>' +
    arc +
    "</svg>";
  return "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
}
