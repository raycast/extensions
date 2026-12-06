import { formatBytes } from "../archive/entries";
import type { FolderAnalysis } from "./folder";
import { bar } from "./folder";

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function analysisMarkdown(a: FolderAnalysis, now: Date = new Date()): string {
  const pct = (b: number) => (a.bytes ? `${((b / a.bytes) * 100).toFixed(1)}%` : "0%");
  const lines = [
    `# Folder analysis: ${a.root}`,
    "",
    `Generated ${now.toISOString()} by FileKit.`,
    "",
    `- **Size:** ${formatBytes(a.bytes)}`,
    `- **Files:** ${a.files.toLocaleString()}`,
    `- **Folders:** ${a.folders.toLocaleString()}`,
    ...(a.stats.truncated ? ["- **Note:** stopped early; the folder has more items than the scan limit."] : []),
    "",
    "## Contents",
    "",
    "| Item | Size | Share | Files |",
    "| --- | ---: | ---: | ---: |",
    ...a.children.map(
      (c) =>
        `| ${c.key.replace(/\|/g, "\\|")}${c.isDir ? "/" : ""} | ${formatBytes(c.bytes)} | ${pct(c.bytes)} | ${c.files} |`,
    ),
    "",
    "## Kinds",
    "",
    "| Kind | Size | Share | Files |",
    "| --- | ---: | --- | ---: |",
    ...a.kinds.map(
      (k) =>
        `| ${k.key} | ${formatBytes(k.bytes)} | ${bar(a.bytes ? k.bytes / a.bytes : 0)} ${pct(k.bytes)} | ${k.files} |`,
    ),
    "",
    "## Largest files",
    "",
    ...a.largest.slice(0, 20).map((f) => `- ${formatBytes(f.size)} — \`${f.rel}\``),
    "",
  ];
  return lines.join("\n");
}

export function analysisCsv(a: FolderAnalysis): string {
  const rows = [
    ["section", "name", "bytes", "files"],
    ...a.children.map((c) => ["contents", c.key, c.bytes, c.files]),
    ...a.kinds.map((k) => ["kind", k.key, k.bytes, k.files]),
    ...a.extensions.map((x) => ["extension", x.key, x.bytes, x.files]),
    ...a.largest.map((f) => ["largest", f.rel, f.size, 1]),
  ];
  return `${rows.map((r) => r.map(csvCell).join(",")).join("\n")}\n`;
}
