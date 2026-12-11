import { Action, ActionPanel, Detail, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { callOpenTool, type Json } from "./lib/api";
import { ErrorDetail, ErrorEmptyView } from "./lib/errors";
import { arr, obj, str, table } from "./lib/format";

type CalculatorListing = { calculator: string; name: string; worksOut: string; scored?: boolean; url: string };

type Field = {
  key: string;
  label: string;
  hint?: string;
  advanced?: boolean;
  kind: "money" | "percent" | "number" | "choice";
  unit?: string;
  options?: { value: string; label: string }[];
};

type CalcRun = {
  status: "ok" | "needs_inputs";
  calculator: { slug: string; name: string; url: string };
  fields: Field[];
  inputs: Record<string, number | string>;
  result: Json | null;
  empty: string;
  pursueAt?: string | null;
  counted?: string | null;
};

function fieldTitle(f: Field): string {
  const unit = f.kind === "money" ? "£" : f.kind === "percent" ? "%" : "";
  return [f.label, unit || f.unit ? `(${[unit, f.unit].filter(Boolean).join(" ")})` : ""].filter(Boolean).join(" ");
}

function resultMarkdown(run: CalcRun): string {
  const r = run.result;
  if (!r) return `# ${run.calculator.name}\n\n${run.empty}`;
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

function CalculatorResult({ slug, inputs }: { slug: string; inputs: Record<string, string> }) {
  const { data, isLoading, error } = usePromise(
    (s: string, i: Record<string, string>) => callOpenTool<CalcRun>("run_calculator", { calculator: s, inputs: i }),
    [slug, inputs],
  );
  if (error) return <ErrorDetail error={error} />;
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={data?.calculator.name ?? "Result"}
      markdown={data ? resultMarkdown(data) : ""}
      actions={
        data ? (
          <ActionPanel>
            <Action.OpenInBrowser title="Open with These Figures" url={data.calculator.url} />
            <Action.CopyToClipboard title="Copy Link" content={data.calculator.url} />
            {data.result ? (
              <Action.CopyToClipboard
                title="Copy Summary"
                content={str(data.result.summary)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            ) : null}
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

function CalculatorForm({ calculator }: { calculator: CalculatorListing }) {
  const { push } = useNavigation();
  // Run with no figures, the calculator's own example: its fields and their starting values.
  const { data, isLoading, error } = usePromise(
    (slug: string) => callOpenTool<CalcRun>("run_calculator", { calculator: slug }),
    [calculator.calculator],
  );
  if (error) return <ErrorDetail error={error} />;

  function submit(values: Record<string, string>) {
    const inputs: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) {
      const t = String(v ?? "")
        .replace(/[£,%\s]/g, "")
        .trim();
      if (t) inputs[k] = t;
    }
    push(<CalculatorResult slug={calculator.calculator} inputs={inputs} />);
  }

  const fields = data?.fields ?? [];
  const field = (f: Field) =>
    f.kind === "choice" ? (
      <Form.Dropdown key={f.key} id={f.key} title={f.label} info={f.hint} defaultValue={str(data?.inputs[f.key])}>
        {(f.options ?? []).map((o) => (
          <Form.Dropdown.Item key={o.value} value={o.value} title={o.label} />
        ))}
      </Form.Dropdown>
    ) : (
      <Form.TextField
        key={f.key}
        id={f.key}
        title={fieldTitle(f)}
        info={f.hint}
        placeholder={f.label}
        defaultValue={str(data?.inputs[f.key])}
      />
    );

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={calculator.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Calculate" icon={Icon.Calculator} onSubmit={submit} />
          <Action.OpenInBrowser title="Open on What Property" url={calculator.url} />
        </ActionPanel>
      }
    >
      {data ? (
        <>
          <Form.Description text={`${calculator.worksOut} Starts from a typical example: change any figure.`} />
          {fields.filter((f) => !f.advanced).map(field)}
          {fields.some((f) => f.advanced) ? <Form.Separator /> : null}
          {fields.filter((f) => f.advanced).map(field)}
        </>
      ) : null}
    </Form>
  );
}

export default function Command() {
  const { data, isLoading, error, revalidate } = useCachedPromise(() =>
    callOpenTool<{ calculators: CalculatorListing[] }>("list_calculators"),
  );
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search calculators">
      {error ? <ErrorEmptyView error={error} onRetry={revalidate} /> : null}
      {(data?.calculators ?? []).map((c) => (
        <List.Item
          key={c.calculator}
          icon={Icon.Calculator}
          title={c.name}
          subtitle={c.worksOut}
          keywords={[c.calculator]}
          accessories={c.scored ? [{ tag: "Scored" }] : []}
          actions={
            <ActionPanel>
              <Action.Push title="Open Calculator" icon={Icon.Calculator} target={<CalculatorForm calculator={c} />} />
              <Action.OpenInBrowser title="Open on What Property" url={c.url} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
