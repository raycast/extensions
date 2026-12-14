import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

type UnknownRecord = Record<string, unknown>;

interface EvaluationRow {
  description: string;
  success: boolean;
  error: boolean;
  reason: string;
  metadata: Record<string, string>;
}

interface GroupStats {
  total: number;
  passed: number;
  failed: number;
  errors: number;
}

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordAt(value: unknown, key: string): UnknownRecord | undefined {
  return isRecord(value) && isRecord(value[key]) ? value[key] : undefined;
}

function stringAt(value: unknown, key: string): string | undefined {
  return isRecord(value) && typeof value[key] === "string" ? value[key] : undefined;
}

function rowsFromDocument(document: unknown): unknown[] {
  if (!isRecord(document)) throw new Error("Promptfoo report must be a JSON object.");
  if (Array.isArray(document.results)) return document.results;
  if (isRecord(document.results) && Array.isArray(document.results.results)) return document.results.results;
  if (isRecord(document.results) && Array.isArray(document.results.outputs)) return document.results.outputs;
  throw new Error("Promptfoo report does not contain a recognized results array.");
}

function redactSensitive(value: string): string {
  return value.replace(
    /(?:AIza[0-9A-Za-z_-]{10,}|github_pat_[0-9A-Za-z_]{10,}|ghp_[0-9A-Za-z]{10,}|sk-[0-9A-Za-z_-]{10,}|xox[baprs]-[0-9A-Za-z-]{10,})/g,
    "[REDACTED]",
  );
}

function extractReason(row: UnknownRecord): string {
  const gradingResult = recordAt(row, "gradingResult");
  const direct =
    stringAt(gradingResult, "reason") ??
    stringAt(row, "error") ??
    stringAt(row, "reason") ??
    "No failure reason recorded.";
  return redactSensitive(direct);
}

function extractMetadata(row: UnknownRecord): Record<string, string> {
  const testCase = recordAt(row, "testCase") ?? recordAt(row, "test") ?? {};
  const raw = recordAt(row, "metadata") ?? recordAt(testCase, "metadata") ?? {};
  const metadata = Object.fromEntries(
    Object.entries(raw).flatMap(([key, value]) =>
      typeof value === "string" || typeof value === "number" || typeof value === "boolean"
        ? [[key, String(value)]]
        : [],
    ),
  );

  if (!metadata.pair) {
    const vars = recordAt(row, "vars") ?? recordAt(testCase, "vars") ?? {};
    const source = stringAt(vars, "sourceLanguageCode");
    const target = stringAt(vars, "targetLanguageCode");
    if (source && target) metadata.pair = `${source}->${target}`;
  }
  const provider = recordAt(row, "provider");
  const providerName = stringAt(provider, "label") ?? stringAt(provider, "id");
  if (providerName) metadata.provider = providerName;
  return metadata;
}

export function extractRows(document: unknown): EvaluationRow[] {
  return rowsFromDocument(document).map((value, index) => {
    if (!isRecord(value)) throw new Error(`Promptfoo result row ${index + 1} is not an object.`);
    const testCase = recordAt(value, "testCase") ?? recordAt(value, "test") ?? {};
    const response = recordAt(value, "response");
    const responseError = response?.error;
    const error =
      responseError === true ||
      (typeof responseError === "string" && responseError.length > 0) ||
      (response === undefined && (value.error === true || (typeof value.error === "string" && value.error.length > 0)));
    return {
      description: stringAt(value, "description") ?? stringAt(testCase, "description") ?? `Result ${index + 1}`,
      success: value.success === true,
      error,
      reason: extractReason(value),
      metadata: extractMetadata(value),
    };
  });
}

function blankStats(): GroupStats {
  return { total: 0, passed: 0, failed: 0, errors: 0 };
}

function addRow(stats: GroupStats, row: EvaluationRow): void {
  stats.total += 1;
  if (row.success) stats.passed += 1;
  else if (row.error) stats.errors += 1;
  else stats.failed += 1;
}

function groupRows(rows: EvaluationRow[], field: string): Map<string, GroupStats> {
  const groups = new Map<string, GroupStats>();
  for (const row of rows) {
    const key = row.metadata[field] ?? "unclassified";
    const stats = groups.get(key) ?? blankStats();
    addRow(stats, row);
    groups.set(key, stats);
  }
  return new Map([...groups.entries()].sort(([left], [right]) => left.localeCompare(right)));
}

function percentage(passed: number, total: number): string {
  return total === 0 ? "0.0%" : `${((passed / total) * 100).toFixed(1)}%`;
}

function escapeCell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function groupTable(title: string, groups: Map<string, GroupStats>): string {
  const lines = [
    `## ${title}`,
    "",
    "| Group | Pass rate | Passed | Failed | Errors | Total |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const [group, stats] of groups) {
    lines.push(
      `| ${escapeCell(group)} | ${percentage(stats.passed, stats.total)} | ${stats.passed} | ${stats.failed} | ${stats.errors} | ${stats.total} |`,
    );
  }
  return lines.join("\n");
}

/** Scores from different judges are not comparable, so the summary names the one used. */
export function judgeOf(document: unknown): string | undefined {
  const options = recordAt(recordAt(recordAt(document, "config"), "defaultTest"), "options");
  if (typeof options?.provider === "string") return options.provider;
  return stringAt(recordAt(options, "provider"), "id");
}

const GROUPINGS = [
  ["By provider", "provider"],
  ["By language pair", "pair"],
  ["By category", "category"],
  ["By difficulty", "difficulty"],
  ["By tier", "tier"],
] as const;

function buildEvaluationReport(document: unknown, generatedAt = new Date()): string {
  const rows = extractRows(document);
  const overall = blankStats();
  rows.forEach((row) => addRow(overall, row));
  const unsuccessful = rows.filter((row) => !row.success);

  const judge = judgeOf(document);
  const sections = [
    "# Vocabuilder Evaluation Report",
    "",
    `Generated: ${generatedAt.toISOString()}`,
    ...(judge ? ["", `Judge: \`${escapeCell(judge)}\``] : []),
    "",
    `Overall: **${overall.passed}/${overall.total} passed (${percentage(overall.passed, overall.total)})**, ${overall.failed} failed, ${overall.errors} provider errors.`,
    "",
    ...GROUPINGS.filter(([, field]) => rows.some((row) => row.metadata[field] !== undefined)).flatMap(
      ([title, field]) => ["", groupTable(title, groupRows(rows, field))],
    ),
  ];

  if (unsuccessful.length > 0) {
    sections.push(
      "",
      "## Failures and provider errors",
      "",
      "| Case | Candidate | Pair | Category | Kind | Reason |",
      "| --- | --- | --- | --- | --- | --- |",
      ...unsuccessful.map(
        (row) =>
          `| ${escapeCell(row.description)} | ${escapeCell(row.metadata.provider ?? "unknown")} | ${escapeCell(row.metadata.pair ?? "unclassified")} | ${escapeCell(row.metadata.category ?? "unclassified")} | ${row.error ? "error" : "failure"} | ${escapeCell(row.reason)} |`,
      ),
    );
  }

  return `${sections.join("\n")}\n`;
}

export async function writeEvaluationReport(inputPath: string, outputPath: string): Promise<void> {
  const document = JSON.parse(await readFile(inputPath, "utf8")) as unknown;
  const report = buildEvaluationReport(document);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, report, "utf8");
  process.stdout.write(`Wrote evaluation summary to ${outputPath}\n`);
}

/** `<run>/promptfoo.json` → `<run>/summary.md`, the pair `npm run eval` writes. */
function defaultSummaryPath(inputPath: string): string {
  return path.join(path.dirname(inputPath), "summary.md");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, output] = process.argv.slice(2);
  if (!input) {
    process.stderr.write("Usage: npm run eval:report -- evals/results/runs/<run>/promptfoo.json [summary.md]\n");
    process.exit(1);
  }
  writeEvaluationReport(path.resolve(input), path.resolve(output ?? defaultSummaryPath(input))).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Evaluation report failed: ${message}\n`);
    process.exitCode = 1;
  });
}

if (import.meta.vitest) {
  const { describe, it, expect } = import.meta.vitest;

  describe("buildEvaluationReport", () => {
    it("summarizes current Promptfoo JSON rows by the suite metadata", () => {
      const report = buildEvaluationReport(
        {
          results: {
            results: [
              {
                description: "en->uk | common | hello",
                success: true,
                metadata: { pair: "en->uk", category: "common", difficulty: "easy", tier: "smoke" },
              },
              {
                description: "en->uk | idiom | red herring",
                success: false,
                gradingResult: { reason: "Literal translation." },
                metadata: { pair: "en->uk", category: "idiom", difficulty: "hard", tier: "challenge" },
              },
            ],
          },
        },
        new Date("2026-07-13T10:00:00.000Z"),
      );

      expect(report).toContain("Overall: **1/2 passed (50.0%)**, 1 failed, 0 provider errors.");
      expect(report).toContain("| en->uk | 50.0% | 1 | 1 | 0 | 2 |");
      expect(report).toContain("| idiom | 0.0% | 0 | 1 | 0 | 1 |");
      expect(report).toContain("Literal translation.");
    });

    it("writes the summary next to the results file of its run", () => {
      const run = "evals/results/runs/2026-11-21T15-42-07Z-a5cd494-gemini-default";
      expect(defaultSummaryPath(`${run}/promptfoo.json`)).toBe(path.join(run, "summary.md"));
    });

    it("names the judge from the run's config", () => {
      const report = buildEvaluationReport({
        config: { defaultTest: { options: { provider: { id: "vertex:gemini-3.1-pro", config: {} } } } },
        results: { results: [{ success: true }] },
      });
      expect(report).toContain("Judge: `vertex:gemini-3.1-pro`");
    });

    it("groups by provider label and leaves out groupings no case is tagged with", () => {
      const report = buildEvaluationReport({
        results: {
          results: [
            {
              success: true,
              provider: { id: "file://promptfoo/provider.ts", label: "vocabuilder-gemini" },
              vars: { sourceLanguageCode: "en", targetLanguageCode: "uk" },
              metadata: { category: "baseline" },
            },
            {
              success: false,
              provider: { id: "file://promptfoo/provider.ts", label: "vocabuilder-openai" },
              vars: { sourceLanguageCode: "en", targetLanguageCode: "uk" },
              metadata: { category: "baseline" },
            },
          ],
        },
      });

      expect(report).toContain("| vocabuilder-gemini | 100.0% | 1 | 0 | 0 | 1 |");
      expect(report).toContain("| vocabuilder-openai | 0.0% | 0 | 1 | 0 | 1 |");
      expect(report).toContain("| en->uk | 50.0% | 1 | 1 | 0 | 2 |");
      expect(report).toContain("## By category");
      expect(report).not.toContain("## By difficulty");
      expect(report).not.toContain("## By tier");
    });

    it("names the candidate behind each failure when several were compared", () => {
      const failure = (label: string) => ({
        success: false,
        description: "bread",
        provider: { id: "file://promptfoo/provider.ts", label },
        vars: { sourceLanguageCode: "en", targetLanguageCode: "uk" },
        metadata: { category: "baseline" },
      });
      const report = buildEvaluationReport({
        results: { results: [failure("vocabuilder-gemini"), failure("vocabuilder-openai")] },
      });

      expect(report).toContain("| bread | vocabuilder-gemini | en->uk | baseline | failure |");
      expect(report).toContain("| bread | vocabuilder-openai | en->uk | baseline | failure |");
    });

    it("classifies Promptfoo assertion reasons as failures rather than provider errors", () => {
      const report = buildEvaluationReport({
        results: {
          results: [
            {
              success: false,
              error: "Translation quality assertion failed.",
              response: { output: '{"status":"ok"}' },
              gradingResult: { reason: "Translation quality assertion failed." },
            },
            {
              success: false,
              error: "Proxy request failed.",
              response: { error: "Proxy request failed." },
            },
          ],
        },
      });

      expect(report).toContain("Overall: **0/2 passed (0.0%)**, 1 failed, 1 provider errors.");
      expect(report).toContain("| failure | Translation quality assertion failed. |");
      expect(report).toContain("| error | Proxy request failed. |");
    });

    it("counts a missing response with a string error as a provider error", () => {
      const report = buildEvaluationReport({
        results: {
          results: [
            {
              success: false,
              error: "ECONNRESET",
            },
          ],
        },
      });

      expect(report).toContain("Overall: **0/1 passed (0.0%)**, 0 failed, 1 provider errors.");
      expect(report).toContain("| error | ECONNRESET |");
    });

    it("redacts likely API keys from failure reasons", () => {
      const report = buildEvaluationReport({
        results: [
          {
            success: false,
            error: "request failed for AIza1234567890abcdef",
            response: { error: "request failed for AIza1234567890abcdef" },
          },
        ],
      });
      expect(report).toContain("[REDACTED]");
      expect(report).not.toContain("AIza1234567890abcdef");
    });
  });
}
