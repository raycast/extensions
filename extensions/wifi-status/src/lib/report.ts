import { recentSpeedTest } from "./diagnose";
import { PRIVATE_IDS } from "./ai-check";
import { mbps, type MainModel } from "./model";
import { wholeMs } from "./speed-model";
import type { Readings } from "./types";

const TONE_NAME = { green: "good", orange: "degraded", red: "bad", blue: "info", grey: "not measured" } as const;

/** The full report as Markdown: verdict, steps, every reading with its color. */
export function mainReport(model: MainModel, r: Readings, options: { forSupport?: boolean } = {}): string {
  const lines: string[] = [];
  const when = new Date(r.at).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  lines.push(`# Wi-Fi Status report (${when})`, "");
  lines.push(`**Verdict:** ${model.verdict.copyValue}`, "");
  if (options.forSupport) {
    // Only say "Wi-Fi and router are fine" when the diagnosis says so.
    lines.push(
      model.diagnosis.state === "provider-problem"
        ? `${
            model.diagnosis.headline.includes("Wi-Fi and router are fine")
              ? "My Wi-Fi and router measure fine; the"
              : /router is fine/.test(model.diagnosis.headline)
                ? "My router answers; the"
                : "The"
          } problem is between my router and the internet. Measurements from my Mac:`
        : "Measurements from my Mac:",
      "",
    );
  } else {
    // The verdict's own steps (the same as the Overview's); none when there is nothing to fix.
    const steps = model.steps.length ? model.steps : ["Nothing to do."];
    lines.push("**What to do:**", ...steps.map((s, i) => `${i + 1}. ${s}`), "");
  }
  for (const banner of model.banners)
    // The VPN banner can name a Tailscale exit node (a device name): keep only the VPN's name and state.
    lines.push(`- ${banner.aiContext}`); // the same text as for the AI: without device names
  if (model.banners.length) lines.push("");
  for (const section of model.details) {
    if (options.forSupport && ["This Mac", "Connection"].includes(section.title)) continue;
    lines.push(`## ${section.title}`, "", "| Reading | Value | Status |", "|---|---|---|");
    for (const item of section.items.filter((i) => !PRIVATE_IDS.has(i.id))) {
      const status = item.tone ? (item.tag ?? TONE_NAME[item.tone]) : "";
      lines.push(`| ${item.title} | ${item.value.replace(/\|/g, "/")} | ${status} |`);
    }
    lines.push("");
  }
  if (r.router?.rtts.length || r.internet?.rtts.length) {
    lines.push("## Raw ping times (ms)", "");
    if (r.router)
      lines.push(`- Router ${r.router.target}: ${r.router.rtts.map((v) => v.toFixed(1)).join(", ") || "no answers"}`);
    if (r.internet)
      lines.push(
        `- Internet ${r.internet.target}: ${r.internet.rtts.map((v) => v.toFixed(1)).join(", ") || "no answers"}`,
      );
    lines.push("");
  }
  // A test from another network or older than an hour is not this connection: it isn't sent to a provider.
  const recent = recentSpeedTest(r);
  if (r.lastSpeedTest && !recent && !options.forSupport) {
    lines.push("## Last speed test", "", "- None on this network in the last hour.", "");
  }
  if (recent) {
    const s = recent;
    lines.push(
      "## Last speed test (this network)",
      "",
      `- ${new Date(s.at).toISOString().slice(0, 16).replace("T", " ")} UTC: download ${mbps(s.downloadMbps)}, upload ${mbps(s.uploadMbps)}, idle ${wholeMs(s.idleMs)}, under load ${wholeMs(s.loadedMs)}, bufferbloat grade ${s.grade ?? "–"}`,
      "",
    );
  }
  // The provider's support gets the facts, not a prompt for an AI assistant.
  if (model.verdict.aiCheck && !options.forSupport)
    lines.push("## Check for AI", "", "```", model.verdict.aiCheck, "```", "");
  lines.push("_Measured with Wi-Fi Status for Raycast._");
  return lines.join("\n");
}
