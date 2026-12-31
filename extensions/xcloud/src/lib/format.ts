import { Color, Icon, type Image } from "@raycast/api";
import type { Monitoring, OverviewServer, Server, Site } from "./types";

/** Parses 26, "26", "27.75" and "13%". */
export function toNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const number = Number.parseFloat(String(value));
  return Number.isFinite(number) ? number : undefined;
}

export function usageOf(monitoring: Monitoring | null | undefined) {
  const disk = monitoring?.disk?.[0];
  return {
    cpu: toNumber(monitoring?.cpu?.usedPercent),
    memory: toNumber(monitoring?.memory?.percent),
    disk: toNumber(disk?.usedPercent),
    diskText: disk ? `${disk.used} of ${disk.total}` : undefined,
  };
}

const SITE_TYPES: Record<string, string> = {
  wordpress: "WordPress",
  laravel: "Laravel",
  "custom-php": "PHP",
  nodejs: "Node.js",
  oneclick: "One-Click App",
  static: "Static",
  lovable: "Lovable",
  rust: "Rust",
  go: "Go",
};
export const siteType = (type: string) => SITE_TYPES[type] ?? type;

const FAILED = /failed|error/;
const BUSY = /new|init|queue|ing$/;

export function serverColor(server: Pick<Server, "status" | "state" | "is_connected">): Color {
  if (FAILED.test(server.status) || server.state === "Error") return Color.Red;
  if (server.is_connected === false && server.status === "provisioned") return Color.Red;
  if (server.status === "disconnected" || server.state === "Disconnected") return Color.Red;
  if (server.status === "low_storage" || server.state === "Warning") return Color.Orange;
  if (server.status === "suspended") return Color.SecondaryText;
  return BUSY.test(server.status) ? Color.Yellow : Color.Green;
}

export function serverStatus(server: Pick<Server, "status" | "status_readable" | "is_connected">): string {
  if (server.status === "provisioned") return server.is_connected === false ? "Disconnected" : "Connected";
  return server.status_readable ?? server.status;
}

export function siteStatus(site: Site): { text: string; color: Color } {
  if (site.is_disabled) return { text: "Disabled", color: Color.SecondaryText };
  if (site.status !== "provisioned") {
    const color = FAILED.test(site.status) ? Color.Red : BUSY.test(site.status) ? Color.Yellow : Color.SecondaryText;
    return { text: site.status_readable ?? site.status, color };
  }
  if (site.is_connected === false) return { text: "Server Disconnected", color: Color.Red };
  if (site.is_git && site.deploy_state === "failed") return { text: "Deploy Failed", color: Color.Red };
  if (site.is_git && site.deploy_state === "in_progress") return { text: "Deploying", color: Color.Yellow };
  return { text: "Live", color: Color.Green };
}

/** What is wrong with a server right now, in words. Empty when it is healthy. */
export function serverProblems(server: OverviewServer): string[] {
  if (server.status === "disconnected" || (server.status === "provisioned" && server.is_connected === false)) {
    return ["disconnected"]; // stored usage figures are out of date then
  }
  if (FAILED.test(server.status)) return [server.status.replaceAll("_", " ")];
  const { usage } = server;
  const problems: string[] = [];
  if (usage?.cpu_high) problems.push(`CPU ${Math.round(usage.cpu_percent ?? 0)}%`);
  if (usage?.ram_low) problems.push(`memory ${Math.round(usage.ram_percent ?? 0)}%`);
  if (usage?.disk_low || usage?.disk_critical) problems.push(`disk ${Math.round(usage.disk_percent ?? 0)}%`);
  // xCloud also warns about things without a figure here, such as a reboot that is needed
  if (problems.length === 0 && ["Error", "Disconnected", "Warning"].includes(server.state ?? "")) {
    problems.push(server.state === "Warning" ? "needs attention" : (server.state as string).toLowerCase());
  }
  return problems;
}

export function taskIcon(status: string): Image.ImageLike {
  if (status === "finished") return { source: Icon.CheckCircle, tintColor: Color.Green };
  if (["failed", "timeout", "killed"].includes(status)) return { source: Icon.XMarkCircle, tintColor: Color.Red };
  return { source: Icon.CircleProgress50, tintColor: Color.Yellow };
}

export const severityColor = (severity: string): Color =>
  ({ critical: Color.Red, error: Color.Red, high: Color.Orange, warning: Color.Orange, medium: Color.Yellow })[
    severity
  ] ?? Color.Blue;

/** A code fence longer than any run of backticks inside the text, so output cannot break out of it. */
export function codeBlock(text: string): string {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}
