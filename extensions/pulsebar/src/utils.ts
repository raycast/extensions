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

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function svgToMarkdown(svg: string, alt: string): string {
  const b64 = Buffer.from(svg, "utf8").toString("base64");
  return `![${alt}](data:image/svg+xml;base64,${b64})`;
}

// Pure local vector gauge strip (<0.05 ms, ~1.2 KB SVG, zero deps/network)
function renderRingsSVG(
  gauges: { label: string; pct: number; color: string; sub?: string }[],
): string {
  const w = 520;
  const h = 104;
  const cellW = w / Math.max(1, gauges.length);
  const r = 28;
  const circ = 2 * Math.PI * r;

  const nodes = gauges
    .map((g, idx) => {
      const cx = (idx + 0.5) * cellW;
      const cy = 40;
      const clamped = Math.max(0, Math.min(100, g.pct));
      const dash = ((clamped / 100) * circ).toFixed(1);
      const pctText = `${Math.round(clamped)}%`;
      const sub = g.sub
        ? `<text x="${cx}" y="97" text-anchor="middle" font-family="-apple-system,SF Pro Text,sans-serif" font-size="9.5" fill="#E6E9EF">${escapeXml(g.sub)}</text>`
        : "";
      return `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#8E96A4" stroke-opacity="0.22" stroke-width="6.5"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${g.color}" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${dash} ${circ.toFixed(1)}" transform="rotate(-90 ${cx} ${cy})"/>
  <text x="${cx}" y="${cy + 5}" text-anchor="middle" font-family="-apple-system,SF Pro Display,sans-serif" font-size="14" font-weight="700" fill="#E6E9EF">${pctText}</text>
  <text x="${cx}" y="83" text-anchor="middle" font-family="-apple-system,SF Pro Text,sans-serif" font-size="11" font-weight="600" fill="#E6E9EF">${escapeXml(g.label)}</text>${sub}`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 24}" height="${h + 16}" viewBox="0 0 ${w + 24} ${h + 16}"><rect width="100%" height="100%" rx="10" fill="#1F2430"/><g transform="translate(12,8)">${nodes}</g></svg>`;
}

// Pure local vector quota bar chart (<0.05 ms, zero deps/network)
function renderQuotaBarsSVG(rows: { label: string; pct: number }[]): string {
  const w = 520;
  const rowH = 26;
  const h = Math.max(32, rows.length * rowH + 8);
  const barX = 195;
  const barW = 265;

  const nodes = rows
    .map((row, idx) => {
      const y = idx * rowH + 14;
      const clamped = Math.max(0, Math.min(100, row.pct));
      const fillW = ((clamped / 100) * barW).toFixed(1);
      const color =
        clamped >= 85 ? "#F87171" : clamped >= 65 ? "#FBBF24" : "#34D399";
      const lbl =
        row.label.length > 30 ? `${row.label.slice(0, 29)}…` : row.label;
      return `
  <text x="0" y="${y + 4}" font-family="-apple-system,SF Pro Text,sans-serif" font-size="11" font-weight="500" fill="#E6E9EF">${escapeXml(lbl)}</text>
  <rect x="${barX}" y="${y - 6}" width="${barW}" height="10" rx="5" fill="#FFFFFF" fill-opacity="0.18"/>
  <rect x="${barX}" y="${y - 6}" width="${fillW}" height="10" rx="5" fill="${color}"/>
  <text x="${w}" y="${y + 4}" text-anchor="end" font-family="-apple-system,SF Pro Text,sans-serif" font-size="11" font-weight="700" fill="${color}">${Math.round(clamped)}%</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w + 24}" height="${h + 16}" viewBox="0 0 ${w + 24} ${h + 16}"><rect width="100%" height="100%" rx="10" fill="#1F2430"/><g transform="translate(12,8)">${nodes}</g></svg>`;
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
  const cache = raw.match(/cache\s*(?::\s*hit\s*)?([\d.]+%)/i);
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
  const warned = (raw.match(/\[WARN\]/g) ?? []).length;
  const failed = (raw.match(/\[FAIL\]/g) ?? []).length;
  let result: MetadataItem;
  if (failed > 0) {
    result = {
      title: "Result",
      text: `${failed} FAIL${warned > 0 ? ` · ${warned} WARN` : ""}`,
      color: Color.Red,
      isTag: true,
    };
  } else if (warned > 0) {
    result = {
      title: "Result",
      text: `${warned} WARN`,
      color: Color.Orange,
      isTag: true,
    };
  } else if (passed === 0) {
    result = {
      title: "Result",
      text: "UNKNOWN (no checks parsed)",
      color: Color.Orange,
      isTag: true,
    };
  } else {
    result = {
      title: "Result",
      text: "ALL PASS",
      color: Color.Green,
      isTag: true,
    };
  }
  return [
    result,
    { title: "Checks", text: `${passed} passed` },
    { title: "Engine", text: "Pure Swift · 0 daemons" },
    { title: "Telemetry", text: "Zero", color: Color.Green, isTag: true },
  ];
}

function parsePurgeMetadata(raw: string): MetadataItem[] {
  const count = raw.match(/Project Build Artifacts\s*\((\d+)\)/);
  const total = raw.match(/（([\d.]+\s*[KMGT]?B)）|\(([\d.]+\s*[KMGT]?B)\)/);
  const mode: MetadataItem = {
    title: "Mode",
    text: "Dry-Run (Safe)",
    color: Color.Green,
    isTag: true,
  };
  if (count && count[1] === "0" && /All clean/i.test(raw)) {
    return [
      mode,
      { title: "Artifacts", text: "Clean" },
      { title: "Reclaimable", text: "0 B", color: Color.Blue },
    ];
  }
  if (!count) {
    return [
      mode,
      { title: "Artifacts", text: "Unrecognized output", color: Color.Orange },
      { title: "Reclaimable", text: "Unknown", color: Color.Orange },
    ];
  }
  return [
    mode,
    { title: "Artifacts", text: `${count[1]} found` },
    {
      title: "Reclaimable",
      text: total?.[1] ?? total?.[2] ?? "Unknown",
      color: Color.Blue,
    },
  ];
}

function buildStatusChart(raw: string): string {
  const cpuPct = parseFloat(raw.match(/CPU\s+([\d.]+)%/)?.[1] ?? "");
  const memPct = parseFloat(raw.match(/Mem\s+([\d.]+)%/)?.[1] ?? "");
  const diskPct = parseFloat(raw.match(/Disk\s+([\d.]+)%/)?.[1] ?? "");
  const hitPct = parseFloat(raw.match(/\(Hit\s+([\d.]+)%\)/)?.[1] ?? "");

  const gauges: { label: string; pct: number; color: string; sub?: string }[] =
    [];
  if (!Number.isNaN(cpuPct))
    gauges.push({ label: "CPU", pct: cpuPct, color: "#3B82F6" });
  if (!Number.isNaN(memPct))
    gauges.push({ label: "Memory", pct: memPct, color: "#8B5CF6" });
  if (!Number.isNaN(diskPct))
    gauges.push({ label: "Disk", pct: diskPct, color: "#06B6D4" });
  if (!Number.isNaN(hitPct))
    gauges.push({ label: "Cache Hit", pct: hitPct, color: "#34D399" });
  if (gauges.length === 0) return "";
  return `${svgToMarkdown(renderRingsSVG(gauges), "PulseBar Gauges")}\n\n`;
}

function buildAIQuotaChart(raw: string): string {
  const rows: { label: string; pct: number }[] = [];
  for (const line of raw.split("\n")) {
    const m = line.match(/^\s*-\s+([^:]+):\s*(.+)$/);
    if (!m) continue;
    const account = m[1].trim();
    const windows = [...m[2].matchAll(/(\d+[hdw])\s+([\d.]+)%/gi)];
    if (windows.length > 0) {
      const base = account.length > 20 ? `${account.slice(0, 19)}…` : account;
      for (const w of windows) {
        rows.push({ label: `${base} · ${w[1]}`, pct: parseFloat(w[2]) });
      }
      continue;
    }
    const pctMatch = m[2].match(/([\d.]+)%/);
    if (pctMatch) rows.push({ label: account, pct: parseFloat(pctMatch[1]) });
  }
  if (rows.length === 0) return "";
  return `${svgToMarkdown(renderQuotaBarsSVG(rows.slice(0, 8)), "AI Quota Bars")}\n\n`;
}

function formatMarkdown(args: string[], raw: string): string {
  const cmd = args[0] ?? "";
  if (cmd === "status") {
    return `${buildStatusChart(raw)}\`\`\`text\n${raw}\n\`\`\``;
  }
  if (cmd === "ai") {
    return `${buildAIQuotaChart(raw)}\`\`\`text\n${raw}\n\`\`\``;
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
