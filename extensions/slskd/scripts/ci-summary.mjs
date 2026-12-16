// Writes a readable Markdown report of a CI run: check outcomes, test totals, per-file results and failures.
// Output goes to the Forgejo/GitHub job summary when available, otherwise to stdout.
//
// Inputs (all optional):
//   LINT, BUILD, TYPECHECK, TEST         step outcomes: success | failure | cancelled | skipped
//   LINT_COMMAND, …, TEST_COMMAND        the command each check ran, if not the default below
//   SUMMARY_TITLE                        heading, e.g. "Tests" (default "CI")
//   REPORT_ARTIFACT                      name of the artifact holding the HTML report
//   reports/vitest.json                  Vitest JSON report
//   reports/coverage/coverage-summary.json  Vitest/Istanbul coverage summary
//   reports/<check>.log                  output of each check, shown when it failed
//
// The same script is used in raycast-slskd and raycast-signal; keep the copies identical.

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { relative } from "node:path";

const REPORTS = "reports";
const LOG_TAIL_LINES = 40;
const MAX_FAILURE_CHARS = 3000;

const CHECKS = [
  { id: "lint", title: "Lint", env: "LINT", command: "npm run lint" },
  { id: "build", title: "Build", env: "BUILD", command: "npm run build" },
  { id: "typecheck", title: "Typecheck", env: "TYPECHECK", command: "npm run typecheck" },
  { id: "test", title: "Tests", env: "TEST", command: "npm test" },
];

const OUTCOME_LABEL = {
  success: "✅ Passed",
  failure: "❌ Failed",
  cancelled: "🚫 Canceled",
  skipped: "⏭️ Skipped",
};

const TEST_ICON = { passed: "✅", failed: "❌", skipped: "⏭️", pending: "⏭️", todo: "📝" };

// eslint-disable-next-line no-control-regex
const stripAnsi = (text) => text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "");

/** Drops stack frames from dependencies and Node internals, and shortens paths to be relative to the repo. */
function cleanStack(text) {
  const root = process.cwd();
  return text
    .split("\n")
    .filter((line) => !/^\s+at .*(node_modules|node:internal|<anonymous>)/.test(line))
    .join("\n")
    .replaceAll(`file://${root}/`, "")
    .replaceAll(`${root}/`, "");
}

const fence = (text, lang = "text") => `\`\`\`\`${lang}\n${text.trimEnd()}\n\`\`\`\`\n`;

const escapeCell = (text) => String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");

function formatDuration(ms) {
  if (!Number.isFinite(ms)) return "–";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

function tail(path, lines, skip = () => false) {
  if (!existsSync(path)) return undefined;
  const all = stripAnsi(readFileSync(path, "utf8"))
    .trimEnd()
    .split("\n")
    .filter((line) => !skip(line));
  const shown = all.slice(-lines).join("\n");
  return all.length > lines ? `… (${all.length - lines} earlier lines omitted)\n${shown}` : shown;
}

function context() {
  const env = process.env;
  const sha = env.GITHUB_SHA ? env.GITHUB_SHA.slice(0, 8) : undefined;
  const parts = [];
  if (env.GITHUB_EVENT_NAME === "pull_request" || env.GITHUB_EVENT_NAME === "pull_request_target") {
    parts.push(`Pull request \`${env.GITHUB_HEAD_REF}\` → \`${env.GITHUB_BASE_REF}\``);
  } else if (env.GITHUB_REF_NAME) {
    parts.push(`Push to \`${env.GITHUB_REF_NAME}\``);
  }
  if (sha) parts.push(`commit \`${sha}\``);
  parts.push(`Node ${process.versions.node}`);
  return parts.join(" · ");
}

function render() {
  const out = [];
  let listedFailures = 0;
  const checks = CHECKS.map((check) => ({
    ...check,
    command: process.env[`${check.env}_COMMAND`] || check.command,
    outcome: process.env[check.env],
  }));
  const title = process.env.SUMMARY_TITLE || "CI";
  const report = readJson(`${REPORTS}/vitest.json`);

  const known = checks.filter((check) => check.outcome);
  const failed = known.some((check) => check.outcome !== "success") || (report && !report.success);

  out.push(`## ${failed ? `❌ ${title} failed` : `✅ ${title} passed`}\n`);
  const where = context();
  if (where) out.push(`${where}\n`);

  // Checks
  if (known.length > 0) {
    out.push("### Checks\n");
    out.push("| Check | Result | Command |", "|---|---|---|");
    for (const check of known) {
      out.push(`| ${check.title} | ${OUTCOME_LABEL[check.outcome] ?? check.outcome} | \`${check.command}\` |`);
    }
    out.push("");
  }

  // Tests
  if (report) {
    const total = report.numTotalTests ?? 0;
    const passed = report.numPassedTests ?? 0;
    const failedCount = report.numFailedTests ?? 0;
    const skipped = (report.numPendingTests ?? 0) + (report.numTodoTests ?? 0);
    const files = report.testResults ?? [];
    const end = Math.max(0, ...files.map((file) => file.endTime ?? 0));
    const duration = report.startTime && end ? end - report.startTime : NaN;

    out.push("### Tests\n");
    out.push(
      `**${passed} passed**${failedCount ? ` · **${failedCount} failed**` : ""}${skipped ? ` · ${skipped} skipped` : ""} · ${total} total · ${formatDuration(duration)}\n`,
    );

    out.push("| | File | Passed | Failed | Skipped | Time |", "|---|---|--:|--:|--:|--:|");
    for (const file of files) {
      const tests = file.assertionResults ?? [];
      const countOf = (...statuses) => tests.filter((test) => statuses.includes(test.status)).length;
      const fileFailed = file.status === "failed" || countOf("failed") > 0;
      const time = file.endTime && file.startTime ? file.endTime - file.startTime : NaN;
      out.push(
        `| ${fileFailed ? "❌" : "✅"} | \`${escapeCell(relative(process.cwd(), file.name))}\` | ${countOf("passed")} | ${countOf("failed")} | ${countOf("skipped", "pending", "todo")} | ${formatDuration(time)} |`,
      );
    }
    out.push("");

    // A file can fail without any failed test, e.g. when it doesn't compile.
    const fileErrors = files.filter((file) => file.status === "failed" && file.message);
    const failures = files.flatMap((file) =>
      (file.assertionResults ?? [])
        .filter((test) => test.status === "failed")
        .map((test) => ({ file: relative(process.cwd(), file.name), test })),
    );

    if (fileErrors.length > 0 || failures.length > 0) {
      out.push("### Failures\n");
      for (const file of fileErrors) {
        out.push(
          `<details open><summary>❌ <code>${relative(process.cwd(), file.name)}</code> failed to run</summary>\n`,
        );
        out.push(fence(cleanStack(stripAnsi(file.message)).slice(0, MAX_FAILURE_CHARS)));
        out.push("</details>\n");
      }
      for (const { file, test } of failures) {
        const name = [...(test.ancestorTitles ?? []), test.title].join(" › ");
        const message = cleanStack(stripAnsi((test.failureMessages ?? []).join("\n\n")));
        const shown =
          message.length > MAX_FAILURE_CHARS ? `${message.slice(0, MAX_FAILURE_CHARS)}\n… (truncated)` : message;
        out.push(`<details open><summary>${TEST_ICON.failed} <code>${file}</code> › ${escapeHtml(name)}</summary>\n`);
        out.push(fence(shown || "(no message)"));
        out.push("</details>\n");
      }
    }

    listedFailures = fileErrors.length + failures.length;

    out.push("<details><summary>All tests</summary>\n");
    for (const file of files) {
      out.push(`\n**\`${relative(process.cwd(), file.name)}\`**\n`);
      for (const test of file.assertionResults ?? []) {
        const name = [...(test.ancestorTitles ?? []), test.title].join(" › ");
        out.push(`- ${TEST_ICON[test.status] ?? "•"} ${escapeHtml(name)}`);
      }
    }
    out.push("\n</details>\n");
  } else if (checks.find((check) => check.id === "test")?.outcome) {
    out.push("### Tests\n", "No test report was produced. See the log of the Tests step.\n");
  }

  out.push(...renderCoverage());

  // Logs of failed checks. For tests only when no failure was listed above, e.g. coverage below the thresholds.
  for (const check of checks.filter((c) => c.outcome === "failure" && (c.id !== "test" || listedFailures === 0))) {
    // In the test log, lines for passing tests only hide the reason.
    const log = tail(`${REPORTS}/${check.id}.log`, LOG_TAIL_LINES, (line) => /^\s*✓/.test(line));
    if (!log) continue;
    out.push(`<details open><summary>❌ ${check.title} output (last ${LOG_TAIL_LINES} lines)</summary>\n`);
    out.push(fence(log));
    out.push("</details>\n");
  }

  if (process.env.REPORT_ARTIFACT) {
    out.push(
      `_The full HTML test report is attached to this run as the \`${process.env.REPORT_ARTIFACT}\` artifact._\n`,
    );
  }

  return out.join("\n");
}

function renderCoverage() {
  const summary = readJson(`${REPORTS}/coverage/coverage-summary.json`);
  if (!summary?.total) return [];
  const metrics = ["lines", "branches", "functions", "statements"];
  const cell = (metric) => (metric ? `${metric.pct}% (${metric.covered}/${metric.total})` : "–");
  const out = ["### Coverage\n"];
  out.push("| Lines | Branches | Functions | Statements |", "|--:|--:|--:|--:|");
  out.push(`| ${metrics.map((m) => cell(summary.total[m])).join(" | ")} |`, "");
  out.push("<details><summary>Coverage per file</summary>\n");
  out.push("| File | Lines | Branches | Functions |", "|---|--:|--:|--:|");
  for (const [file, data] of Object.entries(summary)) {
    if (file === "total") continue;
    const pct = (metric) => `${data[metric]?.pct ?? "–"}%`;
    out.push(
      `| \`${escapeCell(relative(process.cwd(), file))}\` | ${pct("lines")} | ${pct("branches")} | ${pct("functions")} |`,
    );
  }
  out.push("\n</details>\n");
  return out;
}

function escapeHtml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const markdown = render();
const target = process.env.FORGEJO_STEP_SUMMARY || process.env.GITHUB_STEP_SUMMARY;
if (target) {
  appendFileSync(target, `${markdown}\n`);
  console.log(`Wrote the job summary (${markdown.length} characters).`);
}
console.log(markdown);
