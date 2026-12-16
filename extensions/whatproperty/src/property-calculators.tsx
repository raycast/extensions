import { Action, ActionPanel, Detail, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { callOpenTool, type Json } from "./lib/api";
import { ErrorDetail, ErrorEmptyView } from "./lib/errors";
import { str } from "./lib/format";
import { resultMarkdown } from "./lib/calculator-result";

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
  calculator: { slug: string; name: string; url: string | null };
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
        data?.result && data.calculator.url ? (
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
      inputs[k] = String(v ?? "").trim();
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
