import { YTDLP_MAX_AGE_DAYS, formatAge, ytdlpAgeDays, type VersionProbe } from "./tool-freshness.js";

// The Check Tools command: what The Downloader found on this computer, in a
// form that can be read at a glance and pasted into a bug report.

/** One command-line tool as the extension sees it. */
export type ToolCheck = VersionProbe & {
  /** The executable's name: `yt-dlp`, `ffprobe`. */
  id: string;
  /** What it does for the extension. */
  purpose: string;
  /** Where the extension looks for it (found or not). */
  path: string;
  found: boolean;
  /** True when a path preference points at it, rather than the extension finding it. */
  fromPreference: boolean;
  /** Its version is still being asked for. */
  checking?: boolean;
};

export type ToolVerdict = {
  state: "ok" | "old" | "broken" | "missing" | "checking" | "timeout";
  label: string;
  detail?: string;
};

/** Where a tool stands: fine, too old to trust, found but not running, or not there. */
export function toolVerdict(tool: ToolCheck, now: number): ToolVerdict {
  if (!tool.found) return { state: "missing", label: "Not Installed", detail: `Looked for it at ${tool.path}` };
  if (tool.checking) return { state: "checking", label: "Checking…" };
  if (tool.failure) {
    const { kind, code, elapsedMs } = tool.failure;
    const detail = `${elapsedMs} ms${code !== undefined ? ` · ${code}` : ""}`;
    if (kind === "timeout")
      return { state: "timeout", label: "Timed Out", detail: `${detail}. Choose Check Again to retry.` };
    const label = { start: "Couldn't Start", exit: "Nonzero Exit", signal: "Interrupted" }[kind];
    return { state: "broken", label, detail };
  }
  if (!tool.version) {
    return { state: "broken", label: "Doesn't Run", detail: "It was found, but didn't answer when asked its version." };
  }
  if (tool.id === "yt-dlp") {
    const age = ytdlpAgeDays(tool.version, now);
    if (age !== undefined && age > YTDLP_MAX_AGE_DAYS) {
      return {
        state: "old",
        label: "Outdated",
        detail: `${formatAge(age)} old. Sites change faster than that: update it.`,
      };
    }
  }
  return { state: "ok", label: "OK" };
}

/**
 * A tool nothing requires, listed for what it adds (desertant, for Transcript: Transcribe Locally Without Captions).
 * Its absence is never a problem in the summary.
 */
export type OptionalTool = {
  id: string;
  purpose: string;
  path: string;
  found: boolean;
  version?: string;
  /** It needs no install: its first use downloads it (Whisper on Windows). */
  downloadsItself?: string;
  /** The speech model: downloaded, not yet (its first use downloads it), or not known. */
  model?: "downloaded" | "missing" | "unknown";
  checking?: boolean;
};

/** What an optional tool's row and report line say about it. */
export function optionalToolText(tool: OptionalTool): string {
  if (!tool.found) return tool.downloadsItself ?? "Not installed (optional)";
  if (tool.checking) return "Checking…";
  const model =
    tool.model === "downloaded"
      ? "speech model downloaded"
      : tool.model === "missing"
        ? "speech model not downloaded yet (about 700 MB on first use)"
        : "speech model state unknown";
  return [tool.version ?? "version unknown", model].join(" · ");
}

/** The outcome of reading a test link with yt-dlp. */
export type LinkTest = { ok: boolean; detail: string; seconds: number };

export type Diagnostics = {
  /** `macOS 27.0 (arm64)`. */
  system: string;
  raycast: string;
  node: string;
  tools: ToolCheck[];
  /** Tools nothing requires (see `OptionalTool`), where they can be used. */
  optional?: OptionalTool[];
  /** The download folder, and whether files can be written to it. */
  folder: { path: string; writable: boolean };
  /** Settings that change how downloads run. Never secrets. */
  settings: { label: string; value: string }[];
  linkTest?: LinkTest;
};

/** `~/…` for a path inside `home`, so a report doesn't carry the user's account name. */
export function withoutHome(text: string, home: string): string {
  if (!home || home === "/") return text;
  const windows = /^[a-z]:[\\/]|^\\\\/i.test(home);
  const pattern = home.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefix = windows ? pattern.replace(/\\\\|\//g, "[\\\\/]") : pattern;
  return text.replace(new RegExp(`${prefix}(?=$|[\\\\/\\s])`, windows ? "gi" : "g"), "~");
}

/**
 * The diagnostics as Markdown for a bug report. Paths lose the home folder,
 * and nothing secret is in `Diagnostics` to begin with.
 */
export function diagnosticsReport(d: Diagnostics, now: number, home: string): string {
  const clean = (text: string) => withoutHome(text, home);
  const tools = d.tools.map((tool) => {
    const verdict = toolVerdict(tool, now);
    const where = `${clean(tool.path)}${tool.fromPreference ? " (set in preferences)" : ""}`;
    const state =
      verdict.state === "ok" ? "" : ` — ${verdict.label}${verdict.detail ? `: ${clean(verdict.detail)}` : ""}`;
    const version =
      tool.version ?? (!tool.found ? "not installed" : tool.checking ? "still checking" : "unknown version");
    return `- ${tool.id}: ${version} · ${where}${verdict.state === "checking" ? "" : state}`;
  });
  const lines = [
    "### The Downloader diagnostics",
    "",
    `- System: ${d.system}`,
    `- Raycast: ${d.raycast}`,
    `- Node.js: ${d.node}`,
    `- Download folder: ${clean(d.folder.path)}${d.folder.writable ? "" : " — can't be written to"}`,
    "",
    "**Tools**",
    "",
    ...tools,
    "",
    ...(d.optional?.length
      ? [
          "**Optional**",
          "",
          ...d.optional.map((tool) => `- ${tool.id}: ${optionalToolText(tool)} · ${clean(tool.path)}`),
          "",
        ]
      : []),
    "**Settings**",
    "",
    ...d.settings.map((s) => `- ${s.label}: ${clean(s.value)}`),
  ];
  if (d.linkTest) {
    lines.push(
      "",
      "**Test link**",
      "",
      `- ${d.linkTest.ok ? "Read" : "Failed"} in ${d.linkTest.seconds.toFixed(1)}s: ${clean(d.linkTest.detail)}`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/** One line on the whole set: what, if anything, needs attention. */
export function summary(tools: ToolCheck[], now: number): string {
  const verdicts = tools.map((tool) => ({ tool, verdict: toolVerdict(tool, now) }));
  const named = (state: ToolVerdict["state"]) =>
    verdicts.filter((v) => v.verdict.state === state).map((v) => v.tool.id);
  if (named("checking").length) return "Checking versions…";
  const parts = [
    named("timeout").length ? `${named("timeout").join(", ")} timed out — choose Check Again` : "",
    named("broken").length ? `${named("broken").join(", ")} found but not running` : "",
    named("old").length ? `${named("old").join(", ")} outdated` : "",
    named("missing").length ? `${named("missing").join(", ")} not installed` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Every tool was found and runs.";
}
