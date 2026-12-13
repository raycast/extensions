import { arr, obj, str, table } from "./text";
type DisplayRun = {
  calculator: { name: string };
  result: unknown;
  empty: string;
  pursueAt?: string | null;
  counted?: string | null;
};
export function resultMarkdown(run: DisplayRun): string {
  const r = obj(run.result);
  if (!run.result) return `# ${run.calculator.name}\n\n${run.empty}`;
  const headline = obj(r.headline);
  const verdict = obj(r.verdict);
  const verdictLine =
    verdict.key && verdict.key !== "na"
      ? `**${str(verdict.label)}${typeof verdict.score === "number" ? ` · ${verdict.score}/100` : ""}**${
          str(verdict.scoredOn) ? ` on ${str(verdict.scoredOn)}` : ""
        }`
      : str(verdict.label)
        ? `_${str(verdict.label)}_`
        : "";
  const kpis = arr(r.kpis).map((k) => {
    const row = obj(k);
    return [str(row.label), [str(row.value), str(row.sub)].filter(Boolean).join(" · ")] as [string, string];
  });
  const tables = arr(r.tables).map((t) => {
    const tab = obj(t);
    const rows = arr(tab.rows)
      .map((row) => arr(row).map(str))
      .map((row) => (row.length > 1 ? ([row[2] ? `**${row[0]}**` : row[0], row[1]] as [string, string]) : null))
      .filter((row): row is [string, string] => row !== null);
    return rows.length ? `### ${str(tab.caption)}\n\n${table(["", ""], rows)}` : "";
  });
  const holds = arr(verdict.holds).map((h) => `- ${str(h)}`);
  return [
    `# ${str(headline.label)}: ${str(headline.value)}`,
    str(headline.sub),
    verdictLine,
    holds.length ? holds.join("\n") : "",
    run.pursueAt ? `**Pursue at:** ${run.pursueAt}` : "",
    str(r.summary),
    kpis.length ? table(["Figure", "Value"], kpis) : "",
    ...tables,
    arr(r.notes).length
      ? arr(r.notes)
          .map((n) => `- ${str(n)}`)
          .join("\n")
      : "",
    run.counted ? `_${run.counted}_` : "",
    "_Illustrative, not financial or tax advice._",
  ]
    .filter(Boolean)
    .join("\n\n");
}
