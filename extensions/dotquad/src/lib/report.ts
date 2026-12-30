import type { Finding, Report, ReportSection } from "./types";

const ORDER: Finding["level"][] = ["fail", "warn", "info", "pass"];

/** A section's findings, worst first. */
export const sortFindings = (findings: Finding[]) =>
  [...findings].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));

export function problemCount(n: number): string {
  if (!n) return "No problems found";
  return n === 1 ? "1 problem" : `${n} problems`;
}

/** The three problems that cost the grade the most. */
export const fixFirst = (r: Report): Finding[] =>
  r.sections
    .flatMap((s) => s.findings)
    .filter((f) => f.level === "fail" || f.level === "warn")
    .sort((a, b) => b.points - a.points)
    .slice(0, 3);

export function sectionGrade(s: ReportSection): string {
  return s.grade ?? (s.status === "not_applicable" ? "Doesn't apply" : "Not checked");
}

/**
 * Finding text is plain, and can hold characters Markdown would swallow, such as `<address>`. The
 * dots, colons and @ stop Raycast turning an address in it into a link to click.
 */
export const plain = (text: string) => text.replace(/[\\`*_[\]<>#|~.:@]/g, "\\$&");

/** The report as plain text, for a ticket or a chat. */
export function reportText(r: Report): string {
  const lines = [`${r.domain}: ${r.grade ?? "Not graded"}, ${problemCount(r.problems)}`];
  for (const s of r.sections) {
    lines.push("", `${s.title}: ${sectionGrade(s)}`);
    for (const f of sortFindings(s.findings))
      if (f.level === "fail" || f.level === "warn") lines.push(`- ${f.title}. ${f.detail}`);
  }
  return lines.join("\n");
}
