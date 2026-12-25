import type { Status } from "./agent";

export type Tone = "good" | "idle" | "problem";

export function summarize(status: Status): { title: string; tone: Tone } {
  if (status.mode === "off") return { title: "Protection is off", tone: "idle" };
  if (status.permission === "undecided") return { title: "Allow audio recording to finish setup", tone: "problem" };
  if (status.permission === "denied") return { title: "Audio recording is not allowed", tone: "problem" };
  if (status.permission === "unavailable") return { title: "This macOS version is not supported", tone: "problem" };
  if (status.error) return { title: status.error, tone: "problem" };
  if (status.protecting && status.callApps.length > 0) return { title: "Protecting this call", tone: "good" };
  if (status.protecting) return { title: "Protection is active", tone: "good" };
  return { title: "Ready for your next call", tone: "good" };
}
