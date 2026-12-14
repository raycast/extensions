import { Action, ActionPanel, Color, Detail, Icon, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { blended, cheaperElsewhere, cost, fmtUsd, isFirstParty, Model, proUrl, usePrices } from "./prices";

function detailMarkdown(m: Model, all: Model[]): string {
  const rows = [
    ["Input", fmtUsd(m.input)],
    ["Output", fmtUsd(m.output)],
    ...(m.cache_read != null ? [["Cache read", fmtUsd(m.cache_read)]] : []),
    ...(m.cache_write != null ? [["Cache write", fmtUsd(m.cache_write)]] : []),
    ...(m.batch_input != null ? [["Batch in / out", `${fmtUsd(m.batch_input)} / ${fmtUsd(m.batch_output)}`]] : []),
  ];
  const ex = cost(m, 10000, 1000);
  const alts = cheaperElsewhere(all, m);
  return [
    `# ${m.name}`,
    `${m.provider} · \`${m.model}\`${m.status === "retired" ? " · retired" : ""}`,
    "",
    "| | USD per 1M tokens |",
    "|---|---:|",
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    "",
    ex != null ? `A 10k-token prompt with a 1k-token reply costs **${fmtUsd(ex)}**.` : "",
    "",
    alts.length
      ? `**Cheaper elsewhere:** ${alts.map((a) => `${a.provider} ${fmtUsd(a.input)} / ${fmtUsd(a.output)}`).join(", ")}`
      : "",
    "",
    `Checked ${m.checked ?? "n/a"}.`,
    "",
    "---",
    "Prices change without notice. **LLM Prices Pro** gives you prices current to the hour, the full history of every change, and alerts when a model you use is repriced or retired.",
  ].join("\n");
}

function ModelActions({ m, all }: { m: Model; all: Model[] }) {
  return (
    <ActionPanel>
      <Action.Push title="Show Prices" icon={Icon.Eye} target={<ModelDetail m={m} all={all} />} />
      <Action.CopyToClipboard title="Copy Model ID" content={m.model} />
      {m.source_url ? <Action.OpenInBrowser title="Open Provider Pricing Page" url={m.source_url} /> : null}
      <Action.OpenInBrowser title="Hourly Prices and Alerts (LLM Prices Pro)" icon={Icon.Bell} url={proUrl(m)} />
    </ActionPanel>
  );
}

function ModelDetail({ m, all }: { m: Model; all: Model[] }) {
  return <Detail markdown={detailMarkdown(m, all)} actions={<ModelActions m={m} all={all} />} />;
}

export default function Command() {
  const { data, isLoading } = usePrices();
  const [provider, setProvider] = useState("all");
  const all = data?.models ?? [];
  const providers = useMemo(() => [...new Set(all.map((m) => m.provider))].sort(), [all]);
  const shown = useMemo(
    () =>
      all
        .filter((m) => m.status !== "retired" && (provider === "all" || m.provider === provider))
        .sort((a, b) => Number(isFirstParty(b)) - Number(isFirstParty(a)) || blended(a) - blended(b)),
    [all, provider],
  );
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search models: claude sonnet, gpt-5, gemini flash"
      searchBarAccessory={
        <List.Dropdown tooltip="Provider" onChange={setProvider}>
          <List.Dropdown.Item title="All providers" value="all" />
          {providers.map((p) => (
            <List.Dropdown.Item key={p} title={p} value={p} />
          ))}
        </List.Dropdown>
      }
    >
      {shown.map((m) => (
        <List.Item
          key={`${m.provider}/${m.model}`}
          title={m.name}
          subtitle={m.provider}
          keywords={[m.model, m.provider, ...m.aliases]}
          accessories={[
            { tag: { value: `${fmtUsd(m.input)} in`, color: Color.Blue } },
            { tag: { value: `${fmtUsd(m.output)} out`, color: Color.Purple } },
          ]}
          actions={<ModelActions m={m} all={all} />}
        />
      ))}
    </List>
  );
}
