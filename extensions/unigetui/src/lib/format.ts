import os from "node:os";
import { Color, Icon, Keyboard } from "@raycast/api";
import type { ConnectionSummary, OperationInfo, PackageDependencyInfo, PackageRecord } from "./types";

export function modShortcut(extraModifiers: ("shift" | "alt")[], key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  const macMods: Keyboard.KeyModifier[] = ["cmd", ...extraModifiers.map((m) => (m === "alt" ? "opt" : m))];
  const winMods: Keyboard.KeyModifier[] = ["ctrl", ...extraModifiers];
  return {
    macOS: { modifiers: macMods, key },
    Windows: { modifiers: winMods, key },
  };
}

export function escapeMarkdownCell(value: string): string {
  return value
    .replace(/\r\n|\r|\n/g, " ")
    .replace(/(\\*)\|/g, (_, slashes: string) => (slashes.length % 2 === 0 ? `${slashes}\\|` : `${slashes}|`))
    .trim();
}

export function escapeMarkdownText(value: string): string {
  return value.replace(/([\\*_[\]`])/g, "\\$1");
}

/**
 * Raycast on Windows renders unordered Markdown dash bullets with bright red dots.
 * Convert leading Markdown bullet lines in external package notes to safe unicode bullets.
 */
export function sanitizeExternalMarkdown(value: string): string {
  return value
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/^(\s*)[-*+]\s+/, "$1• "))
    .join("\n")
    .trim();
}

export function buildKeyValueTable(rows: [string, string][]): string {
  const nonEmpty = rows.filter(([, val]) => val.trim().length > 0);
  if (nonEmpty.length === 0) {
    return "";
  }
  const lines = ["| Field | Value |", "| --- | --- |"];
  for (const [key, value] of nonEmpty) {
    lines.push(`| ${escapeMarkdownCell(key)} | ${escapeMarkdownCell(value)} |`);
  }
  return lines.join("\n");
}

export function buildMarkdownTable(headers: string[], rows: string[][]): string {
  if (headers.length === 0 || rows.length === 0) {
    return "";
  }
  const head = `| ${headers.map(escapeMarkdownCell).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.map(escapeMarkdownCell).join(" | ")} |`);
  return [head, sep, ...body].join("\n");
}

export function buildSafeCodeBlock(content: string, language = ""): string {
  const matches = content.match(/`+/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  const fence = "`".repeat(Math.max(3, maxRun + 1));
  return `${fence}${language}\n${content}\n${fence}`;
}

export function inlineCode(value: string): string {
  const matches = value.match(/`+/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  const ticks = "`".repeat(maxRun + 1);
  const needsSpace = value.startsWith("`") || value.endsWith("`");
  return needsSpace ? `${ticks} ${value} ${ticks}` : `${ticks}${value}${ticks}`;
}

export function isHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function parseTcpPort(raw: string | undefined, fallback = 7058): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return fallback;
  const port = Number.parseInt(trimmed, 10);
  return port >= 1 && port <= 65535 ? port : fallback;
}

export function parseSearchMaxResults(raw: string | undefined, fallback = 50): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, 200);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return unit === 0 ? `${Math.round(value)} B` : `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

export function formatDurationMs(ms: number | undefined | null): string {
  if (ms === undefined || ms === null || !Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return "Just now";
  if (diffMs >= 0 && diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs >= 0 && diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDependencyLabel(dep: string | PackageDependencyInfo): string {
  if (typeof dep === "string") return dep;
  const label = dep.name || dep.id || "Unknown";
  return dep.version ? `${label} (${dep.version})` : label;
}

export function getPackageIdentityKey(
  pkg: Pick<PackageRecord, "manager" | "source" | "id" | "reportedScope" | "version" | "newVersion">,
): string {
  return [
    pkg.manager.toLowerCase(),
    pkg.source.toLowerCase(),
    pkg.id.toLowerCase(),
    (pkg.reportedScope ?? "").toLowerCase(),
    (pkg.version ?? "").toLowerCase(),
    (pkg.newVersion ?? "").toLowerCase(),
  ].join("::");
}

export function buildUniquePackageKeys(
  packages: Pick<PackageRecord, "manager" | "source" | "id" | "reportedScope" | "version" | "newVersion">[],
): string[] {
  const seen = new Map<string, number>();
  return packages.map((pkg) => {
    const base = getPackageIdentityKey(pkg);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}#${count}`;
  });
}

export function shortenHomePath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) return "";
  const home = os.homedir();
  if (!home) return trimmed;
  if (process.platform === "win32") {
    const normHome = home.replace(/[\\/]+$/, "").toLowerCase();
    const lower = trimmed.toLowerCase();
    if (lower === normHome) return "~";
    if (lower.startsWith(`${normHome}\\`) || lower.startsWith(`${normHome}/`)) {
      return `~${trimmed.slice(normHome.length)}`;
    }
    return trimmed;
  }
  const normHome = home.replace(/\/+$/, "");
  if (trimmed === normHome) return "~";
  if (trimmed.startsWith(`${normHome}/`)) {
    return `~${trimmed.slice(normHome.length)}`;
  }
  return trimmed;
}

export function formatOperationTitle(op: Pick<OperationInfo, "kind" | "title" | "package" | "sourceName">): string {
  const target = op.package?.name || op.package?.id || op.sourceName;
  if (target) {
    switch ((op.kind || "").toLowerCase()) {
      case "update-package":
        return `Update ${target}`;
      case "install-package":
        return `Install ${target}`;
      case "uninstall-package":
        return `Uninstall ${target}`;
      case "download-package":
        return `Download ${target}`;
      case "add-source":
        return `Add Source ${target}`;
      case "remove-source":
        return `Remove Source ${target}`;
      default:
        break;
    }
  }
  return op.title || target || formatActionLabel(op.kind || "operation");
}

export function formatOperationSubtitle(
  op: Pick<OperationInfo, "status" | "queuePosition" | "package" | "liveLine" | "id">,
): string {
  const status = (op.status || "").toLowerCase();
  if (status === "inqueue" || status === "queued") {
    const pkgId = op.package?.id;
    const pos = op.queuePosition !== null ? `Queued (#${op.queuePosition})` : "Queued";
    return pkgId ? `${pkgId} · ${pos}` : pos;
  }
  if (op.package?.id) {
    return op.package.id;
  }
  return op.liveLine || op.id;
}

const MANAGER_DISPLAY_NAMES: Record<string, string> = {
  winget: "WinGet",
  scoop: "Scoop",
  chocolatey: "Chocolatey",
  npm: "npm",
  pip: "Pip",
  cargo: "Cargo",
  "dotnet-tool": ".NET Tool",
  winps: "PowerShell 5.x",
  powershell: "PowerShell 5.x",
  pwsh: "PowerShell 7.x",
  powershell7: "PowerShell 7.x",
  installer: "Installer",
  vcpkg: "vcpkg",
  bun: "Bun",
  homebrew: "Homebrew",
  brew: "Homebrew",
  apt: "APT",
  dnf: "DNF",
  pacman: "Pacman",
  flatpak: "Flatpak",
  snap: "Snap",
};

export function formatManagerLabel(manager: string): string {
  const key = manager.trim().toLowerCase();
  return MANAGER_DISPLAY_NAMES[key] ?? manager;
}

export function getManagerColor(manager: string): Color {
  switch (manager.trim().toLowerCase()) {
    case "winget":
      return Color.Blue;
    case "scoop":
      return Color.Green;
    case "chocolatey":
      return Color.Orange;
    case "npm":
    case "bun":
      return Color.Magenta;
    case "cargo":
      return Color.Yellow;
    case "pip":
      return Color.Purple;
    case "homebrew":
    case "brew":
      return Color.Orange;
    case "dotnet-tool":
    case "winps":
    case "powershell":
    case "pwsh":
    case "powershell7":
      return Color.Blue;
    default:
      return Color.SecondaryText;
  }
}

export function getOperationStatusVisual(status: string): { icon: Icon; color: Color; label: string } {
  const normalized = status.trim().toLowerCase();
  switch (normalized) {
    case "running":
      return { icon: Icon.CircleProgress50, color: Color.Blue, label: "Running" };
    case "inqueue":
    case "queued":
      return { icon: Icon.Clock, color: Color.Orange, label: "Queued" };
    case "succeeded":
    case "success":
      return { icon: Icon.CheckCircle, color: Color.Green, label: "Succeeded" };
    case "failed":
    case "error":
      return { icon: Icon.XMarkCircle, color: Color.Red, label: "Failed" };
    case "canceled":
    case "cancelled":
      return { icon: Icon.MinusCircle, color: Color.SecondaryText, label: "Canceled" };
    default:
      return { icon: Icon.Dot, color: Color.SecondaryText, label: status || "Unknown" };
  }
}

export function getManagerHealthVisual(
  enabled: boolean,
  ready: boolean,
  healthState?: string,
  needsAttention?: boolean,
): { icon: Icon; color: Color; label: string } {
  if (!enabled) {
    return { icon: Icon.MinusCircle, color: Color.SecondaryText, label: "Disabled" };
  }
  if (!ready) {
    return { icon: Icon.ExclamationMark, color: Color.Orange, label: "Not Ready" };
  }
  const state = (healthState ?? "").trim().toLowerCase();
  if (state === "unhealthy" || state === "failed") {
    return { icon: Icon.XMarkCircle, color: Color.Red, label: "Unhealthy" };
  }
  if (needsAttention || state === "degraded" || state === "warning") {
    return { icon: Icon.Warning, color: Color.Orange, label: "Needs Attention" };
  }
  return { icon: Icon.CheckCircle, color: Color.Green, label: "Healthy" };
}

export function formatConnectionBadge(connection: ConnectionSummary | undefined): string {
  if (!connection) return "";
  if (connection.protocol === "legacy-widgets") {
    return `Legacy API (${connection.endpointLabel})`;
  }
  const versionText = connection.version ? `v${connection.version}` : "IPC v1";
  return `${versionText} · ${connection.transport === "named-pipe" ? "IPC" : "TCP"}`;
}

export function formatActionLabel(action: string): string {
  return action
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function getShowInFileManagerTitle(): string {
  return process.platform === "win32" ? "Show in File Explorer" : "Show in Finder";
}
