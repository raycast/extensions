/**
 * The full health report — issues, severity buckets, score and statistics —
 * computed once and shared by every surface that shows health state: the
 * Health Check view (the issues), the home surface and the Tools command
 * (badge + summary pane). One computation, so every badge and count agrees.
 */

import { useEffect, useMemo, useState } from "react";
import type { LogicalSection } from "../lib/parse-zshrc";
import { createConditionalState, extractDetailed } from "../lib/pattern-registry";
import { calculateStatistics, type ZshrcStatistics } from "../utils/statistics";
import {
  detectDuplicates,
  detectDuplicateExports,
  detectBrokenSources,
  type DuplicateResult,
  type BrokenSourceResult,
} from "../utils/validation";
import { FILE_CONSTANTS, MODERN_COLORS } from "../constants";
import { log } from "../utils/logger";

export interface HealthIssue {
  id: string;
  severity: "error" | "warning" | "info";
  title: string;
  description: string;
  category: "duplicates" | "broken" | "organization";
  details?: string;
}

export interface HealthScore {
  score: number;
  label: string;
  color: string;
}

export interface HealthReport {
  issues: HealthIssue[];
  errorIssues: HealthIssue[];
  warningIssues: HealthIssue[];
  infoIssues: HealthIssue[];
  score: HealthScore;
  stats: ZshrcStatistics | null;
  /** True while the async broken-source check is still running */
  isChecking: boolean;
  /** Non-null when an async health check failed rather than completing cleanly */
  checkError: string | null;
}

/**
 * Creates health issues from validation results
 */
export function createHealthIssues(
  duplicateAliases: DuplicateResult,
  duplicateExports: DuplicateResult,
  brokenSources: BrokenSourceResult,
  skippedLongLines: readonly number[] = [],
): HealthIssue[] {
  const issues: HealthIssue[] = [];

  duplicateAliases.duplicates.forEach((dup) => {
    issues.push({
      id: `dup-alias-${dup.name}`,
      severity: "warning",
      title: `Duplicate alias: ${dup.name}`,
      description: `Defined ${dup.count} times in: ${dup.sections.join(", ")}`,
      category: "duplicates",
      details: `The alias "${dup.name}" is defined ${dup.count} times. Only the last definition will be active.`,
    });
  });

  duplicateExports.duplicates.forEach((dup) => {
    issues.push({
      id: `dup-export-${dup.name}`,
      severity: "warning",
      title: `Duplicate export: ${dup.name}`,
      description: `Defined ${dup.count} times in: ${dup.sections.join(", ")}`,
      category: "duplicates",
      details: `The export "${dup.name}" is defined ${dup.count} times. Only the last value will be used.`,
    });
  });

  brokenSources.brokenSources.forEach((broken) => {
    issues.push({
      id: `broken-${broken.path}`,
      severity: "error",
      title: `Missing source file`,
      description: broken.path,
      category: "broken",
      details: `The file "${broken.expandedPath}" does not exist or is not readable. This will cause an error when the shell starts.`,
    });
  });

  if (skippedLongLines.length > 0) {
    const preview =
      skippedLongLines.length <= 5
        ? skippedLongLines.join(", ")
        : `${skippedLongLines.slice(0, 5).join(", ")} (+${skippedLongLines.length - 5} more)`;
    issues.push({
      id: "long-lines-skipped",
      severity: "info",
      title: "Long lines skipped from parsing",
      description: `${skippedLongLines.length} ${skippedLongLines.length === 1 ? "line exceeds" : "lines exceed"} ${FILE_CONSTANTS.MAX_LINE_LENGTH} characters (line${skippedLongLines.length === 1 ? "" : "s"} ${preview})`,
      category: "organization",
      details: `Lines longer than ${FILE_CONSTANTS.MAX_LINE_LENGTH} characters are skipped during parsing to keep scanning fast. Entries on those lines may not appear in Health Check or category views.`,
    });
  }

  return issues;
}

/**
 * Calculates overall health score
 */
export function calculateHealthScore(issues: HealthIssue[]): HealthScore {
  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  let score = 100;
  score -= errorCount * 20;
  score -= warningCount * 5;
  score = Math.max(0, score);

  let label: string;
  let color: string;

  if (score >= 90) {
    label = "Excellent";
    color = MODERN_COLORS.success;
  } else if (score >= 70) {
    label = "Good";
    color = MODERN_COLORS.primary;
  } else if (score >= 50) {
    label = "Fair";
    color = MODERN_COLORS.warning;
  } else {
    label = "Needs Attention";
    color = MODERN_COLORS.error;
  }

  return { score, label, color };
}

/**
 * The health summary markdown rendered on the home surface's Health row and
 * the Tools command's Health Check pane — one builder, so they never drift.
 */
export function healthSummaryMarkdown(
  report: HealthReport,
  options?: { loadError?: Error | null; isLoading?: boolean },
): string {
  if (options?.isLoading) {
    return [`# Checking Configuration…`, ``, `🔄 Loading your zshrc to run Health Check…`].join("\n");
  }

  if (options?.loadError) {
    return [
      `# Health Check Unavailable`,
      ``,
      `⚠️ Could not load your zshrc: ${options.loadError.message}`,
      ``,
      `Fix file access or refresh to run Health Check.`,
    ].join("\n");
  }

  return [
    `# Health Score: ${report.score.score}/100`,
    ``,
    `**Status:** ${report.score.label}`,
    ``,
    `## Summary`,
    `- 🔴 **Errors:** ${report.errorIssues.length}`,
    `- 🟡 **Warnings:** ${report.warningIssues.length}`,
    `- 🔵 **Info:** ${report.infoIssues.length}`,
    ``,
    `## Statistics`,
    `- **Total Aliases:** ${report.stats?.aliases.length || 0}`,
    `- **Total Exports:** ${report.stats?.exports.length || 0}`,
    `- **Total Sources:** ${report.stats?.sources.length || 0}`,
    ``,
    report.isChecking
      ? "🔄 Still checking source files — counts may grow."
      : report.checkError
        ? `⚠️ Health check incomplete: ${report.checkError}`
        : report.issues.length === 0
          ? "✅ No issues found! Your configuration looks healthy."
          : "Open Health Check to review each issue.",
  ].join("\n");
}

/** A broken-source result tagged with the stats snapshot it was computed for. */
interface BrokenForStats {
  forStats: ZshrcStatistics | null;
  result: BrokenSourceResult;
  error: string | null;
}

interface ScopedEntries {
  aliases: Array<{ name: string; command: string; section: string; conditionalBranch?: string | undefined }>;
  exports: Array<{ variable: string; value: string; section: string; conditionalBranch?: string | undefined }>;
  sources: Array<{ path: string; section: string; guarded?: boolean | undefined }>;
  skippedLongLines: number[];
}

const EMPTY_SCOPED_ENTRIES: ScopedEntries = { aliases: [], exports: [], sources: [], skippedLongLines: [] };

export function useHealthReport(sections: readonly LogicalSection[]): HealthReport {
  const [broken, setBroken] = useState<BrokenForStats | null>(null);

  const stats = useMemo(() => (sections.length > 0 ? calculateStatistics(sections) : null), [sections]);

  // Extract section-scoped entries directly from the parser once while
  // threading one shared ConditionalState across sections in file order so
  // opposing branches that span section headers (e.g. `# [Mac]` / `# [Other]`)
  // retain their shared conditional identity and independent conditionals get
  // distinct monotonically increasing IDs.
  const scopedEntries = useMemo<ScopedEntries>(() => {
    if (sections.length === 0) {
      return EMPTY_SCOPED_ENTRIES;
    }
    const aliases: ScopedEntries["aliases"] = [];
    const exports: ScopedEntries["exports"] = [];
    const sources: ScopedEntries["sources"] = [];
    const skippedLongLines: number[] = [];
    const conditionalState = createConditionalState();

    for (const section of sections) {
      const detailed = extractDetailed(section.content, conditionalState);
      const extracted = detailed.entries;

      if (section.skippedLongLines !== undefined) {
        skippedLongLines.push(...section.skippedLongLines);
      } else {
        for (const localLine of detailed.skippedLongLines) {
          skippedLongLines.push(section.startLine + localLine - 1);
        }
      }

      for (const alias of extracted.aliases) {
        aliases.push({
          name: alias.name,
          command: alias.command,
          section: section.label,
          conditionalBranch: alias.conditionalBranch,
        });
      }
      for (const exp of extracted.exports) {
        exports.push({
          variable: exp.variable,
          value: exp.value,
          section: section.label,
          conditionalBranch: exp.conditionalBranch,
        });
      }
      for (const src of extracted.sources) {
        sources.push({
          path: src.path,
          section: section.label,
          ...(src.guarded ? { guarded: src.guarded } : {}),
        });
      }
    }

    return { aliases, exports, sources, skippedLongLines };
  }, [sections]);

  // Pending is DERIVED from data identity, never from effect timing: a check
  // is owed whenever there are stats that the stored result was not computed
  // for. This is true on the very first render and immediately true again
  // when the sections change — with no window where a stale or absent result
  // reads as settled.
  const isChecking = stats !== null && broken?.forStats !== stats;

  const duplicateAliases = useMemo(() => {
    if (!stats) return { duplicates: [], totalDuplicates: 0 };
    return detectDuplicates(scopedEntries.aliases, "name");
  }, [stats, scopedEntries.aliases]);

  const duplicateExports = useMemo(() => {
    if (!stats) return { duplicates: [], totalDuplicates: 0 };
    return detectDuplicateExports(scopedEntries.exports);
  }, [stats, scopedEntries.exports]);

  useEffect(() => {
    let cancelled = false;
    async function checkBrokenSources() {
      if (!stats || scopedEntries.sources.length === 0) {
        setBroken({ forStats: stats, result: { brokenSources: [], totalBroken: 0 }, error: null });
        return;
      }
      try {
        const result = await detectBrokenSources(scopedEntries.sources);
        if (!cancelled) setBroken({ forStats: stats, result, error: null });
      } catch (error) {
        log.zsh.error("Failed to detect broken sources", error);
        const message = error instanceof Error ? error.message : "Failed to verify sourced files";
        if (!cancelled) setBroken({ forStats: stats, result: { brokenSources: [], totalBroken: 0 }, error: message });
      }
    }
    checkBrokenSources();
    return () => {
      cancelled = true;
    };
  }, [stats, scopedEntries.sources]);

  // Duplicate detection is synchronous and always current, so it is never
  // suppressed. Broken-source issues join once the check for THIS stats
  // snapshot has settled; a stale result from a previous snapshot is not
  // mixed in.
  const settledForStats = broken !== null && broken.forStats === stats ? broken : null;
  const checkError = settledForStats?.error ?? null;

  const issues = useMemo(() => {
    const settledBroken = settledForStats?.result ?? { brokenSources: [], totalBroken: 0 };
    return createHealthIssues(duplicateAliases, duplicateExports, settledBroken, scopedEntries.skippedLongLines);
  }, [duplicateAliases, duplicateExports, settledForStats, scopedEntries.skippedLongLines]);

  const score = useMemo(() => calculateHealthScore(issues), [issues]);

  return {
    issues,
    errorIssues: issues.filter((i) => i.severity === "error"),
    warningIssues: issues.filter((i) => i.severity === "warning"),
    infoIssues: issues.filter((i) => i.severity === "info"),
    score,
    stats,
    isChecking,
    checkError,
  };
}
