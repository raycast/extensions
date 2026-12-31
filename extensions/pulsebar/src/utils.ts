import { Color } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const CANDIDATE_BINS = [
  "/opt/homebrew/bin/pulsebar",
  "/usr/local/bin/pulsebar",
  "/Applications/PulseBar.app/Contents/MacOS/PulseBar",
];

export const INSTALL_GUIDE_MD = `# PulseBar Not Found

PulseBar is a pure-Swift, local-first macOS menu bar cockpit (~16 MB RAM, 0.0% idle CPU, zero telemetry).

Install it first via Homebrew or the one-line installer:

\`\`\`bash
brew install --cask gaecoli/tap/pulsebar
\`\`\`

or:

\`\`\`bash
curl -fsSL https://raw.githubusercontent.com/gaecoli/pulsebar/main/scripts/install.sh | bash
\`\`\`

Once installed, press **⌘R** in Raycast to refresh.`;

export interface MetadataItem {
  title: string;
  text: string;
  color?: Color;
  isTag?: boolean;
}

export interface PulseBarResult {
  ok: boolean;
  markdown: string;
  raw: string;
  metadata: MetadataItem[];
}

export function findPulseBarBin(): string | null {
  for (const p of CANDIDATE_BINS) {
    if (existsSync(p)) return p;
  }
  return null;
}

function parseStatusMetadata(raw: string): MetadataItem[] {
  const items: MetadataItem[] = [];
  const cpu = raw.match(/CPU\s+([\d.]+%)/);
  const mem = raw.match(/Mem\s+([\d.]+%\s*\([^)]+\))/);
  const disk = raw.match(/Disk\s+[\d.]+%\s*\(free\s*([^)]+)\)/);
  const net = raw.match(/Net\/Power:\s*([^|]+)/);
  const temp = raw.match(/·\s*([\d.]+°C)/);
  const usd = raw.match(/Est\.\s*USD\s*:\s*(\$[\d.]+)/);
  const hit = raw.match(/\(Hit\s+([\d.]+%)\)/);

  if (cpu)
    items.push({ title: "CPU", text: cpu[1], color: Color.Blue, isTag: true });
  if (temp)
    items.push({ title: "SoC Temp", text: temp[1], color: Color.Green });
  if (mem) items.push({ title: "Memory", text: mem[1] });
  if (disk) items.push({ title: "Disk Free", text: disk[1].trim() });
  if (net) items.push({ title: "Network", text: net[1].trim() });
  if (usd)
    items.push({
      title: "Today AI",
      text: usd[1],
      color: Color.Purple,
      isTag: true,
    });
  if (hit)
    items.push({
      title: "Cache Hit",
      text: hit[1],
      color: Color.Green,
      isTag: true,
    });
  return items;
}

function parseAIMetadata(raw: string): MetadataItem[] {
  const items: MetadataItem[] = [];
  const tokens = raw.match(/Today\s*:\s*([\d.]+[KMB]?\s*tokens)/i);
  const cost = raw.match(/·\s*(\$[\d.]+)/);
  const saved = raw.match(/saved\s*(\$[\d.]+)/i);
  const cache = raw.match(/cache\s*([\d.]+%)/i);
  const quotaCount = (raw.match(/^\s*-\s+/gm) ?? []).length;

  if (tokens)
    items.push({
      title: "Tokens",
      text: tokens[1],
      color: Color.Blue,
      isTag: true,
    });
  if (cost)
    items.push({
      title: "Est. Cost",
      text: cost[1],
      color: Color.Purple,
      isTag: true,
    });
  if (saved)
    items.push({ title: "Cache Saved", text: saved[1], color: Color.Green });
  if (cache)
    items.push({
      title: "Cache Hit",
      text: cache[1],
      color: Color.Green,
      isTag: true,
    });
  if (quotaCount > 0)
    items.push({ title: "Accounts", text: `${quotaCount} tracked` });
  return items;
}

function parseDoctorMetadata(raw: string): MetadataItem[] {
  const passed = (raw.match(/\[PASS\]/g) ?? []).length;
  const warned = (raw.match(/\[WARN\]|\[FAIL\]/g) ?? []).length;
  return [
    {
      title: "Result",
      text: warned === 0 ? "ALL PASS" : `${warned} WARN`,
      color: warned === 0 ? Color.Green : Color.Orange,
      isTag: true,
    },
    { title: "Checks", text: `${passed} passed` },
    { title: "Engine", text: "Pure Swift · 0 daemons" },
    { title: "Telemetry", text: "Zero", color: Color.Green, isTag: true },
  ];
}

function parsePurgeMetadata(raw: string): MetadataItem[] {
  const count = raw.match(/Project Build Artifacts\s*\((\d+)\)/);
  const total = raw.match(/（([\d.]+\s*[KMGT]?B)）|\(([\d.]+\s*[KMGT]?B)\)/);
  return [
    { title: "Mode", text: "Dry-Run (Safe)", color: Color.Green, isTag: true },
    { title: "Artifacts", text: count ? `${count[1]} found` : "Clean" },
    {
      title: "Reclaimable",
      text: total?.[1] ?? total?.[2] ?? "0 B",
      color: Color.Blue,
    },
  ];
}

function formatMarkdown(args: string[], raw: string): string {
  const cmd = args[0] ?? "";
  if (cmd === "status") {
    return `## System Status\n\n\`\`\`text\n${raw}\n\`\`\``;
  }
  if (cmd === "ai") {
    return `## AI Usage & Quotas\n\n\`\`\`text\n${raw}\n\`\`\``;
  }
  if (cmd === "doctor") {
    return `## Local Health & Privacy Doctor\n\n\`\`\`text\n${raw}\n\`\`\``;
  }
  if (cmd === "purge") {
    return `## Rebuildable Build Artifacts (Dry-Run)\n\n\`\`\`text\n${raw}\n\`\`\``;
  }
  return "```text\n" + (raw || "No output") + "\n```";
}

function buildMetadata(args: string[], raw: string): MetadataItem[] {
  const cmd = args[0] ?? "";
  if (cmd === "status") return parseStatusMetadata(raw);
  if (cmd === "ai") return parseAIMetadata(raw);
  if (cmd === "doctor") return parseDoctorMetadata(raw);
  if (cmd === "purge") return parsePurgeMetadata(raw);
  return [];
}

export async function runPulseBar(args: string[]): Promise<PulseBarResult> {
  const bin = findPulseBarBin();
  if (!bin) {
    return {
      ok: false,
      markdown: INSTALL_GUIDE_MD,
      raw: "",
      metadata: [
        {
          title: "Status",
          text: "CLI Not Found",
          color: Color.Orange,
          isTag: true,
        },
      ],
    };
  }
  try {
    const { stdout } = await execFileAsync(bin, args, {
      timeout: 10_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const raw = stdout.trim();
    return {
      ok: true,
      raw,
      markdown: formatMarkdown(args, raw),
      metadata: buildMetadata(args, raw),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      raw: msg,
      markdown: `### Failed to run PulseBar\n\n\`\`\`text\n${msg}\n\`\`\``,
      metadata: [
        { title: "Status", text: "Error", color: Color.Red, isTag: true },
      ],
    };
  }
}
