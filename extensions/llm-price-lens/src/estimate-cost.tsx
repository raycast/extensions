import { Action, ActionPanel, Icon, LaunchProps, List } from "@raycast/api";
import { useMemo } from "react";
import { cost, fmtUsd, Model, proUrl, usePrices } from "./prices";

function parseTokens(s: string): number {
  const m = String(s)
    .trim()
    .toLowerCase()
    .match(/^([\d.,]+)\s*([km]?)$/);
  if (!m) return NaN;
  const n = Number(m[1].replace(/,/g, ""));
  return m[2] === "k" ? n * 1e3 : m[2] === "m" ? n * 1e6 : n;
}

export default function Command(props: LaunchProps<{ arguments: Arguments.EstimateCost }>) {
  const tin = parseTokens(props.arguments.inputTokens);
  const tout = parseTokens(props.arguments.outputTokens);
  const { data, isLoading } = usePrices();
  const rows = useMemo(() => {
    if (!data || !isFinite(tin) || !isFinite(tout)) return [];
    return data.models
      .filter((m) => m.status !== "retired")
      .map((m) => ({ m, c: cost(m, tin, tout) }))
      .filter((r): r is { m: Model; c: number } => r.c != null)
      .sort((a, b) => a.c - b.c);
  }, [data, tin, tout]);
  if (!isFinite(tin) || !isFinite(tout)) {
    return (
      <List>
        <List.EmptyView title="Token counts must be numbers" description="For example 12000, 12k or 1.5m." />
      </List>
    );
  }
  return (
    <List
      isLoading={isLoading}
      navigationTitle={`${tin.toLocaleString("en-US")} in + ${tout.toLocaleString("en-US")} out`}
      searchBarPlaceholder="Filter models"
    >
      {rows.map(({ m, c }) => (
        <List.Item
          key={`${m.provider}/${m.model}`}
          title={m.name}
          subtitle={m.provider}
          keywords={[m.model, ...m.aliases]}
          accessories={[{ text: `${fmtUsd(c)} per call` }, { text: `${fmtUsd(c * 1e5)} per 100k calls` }]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Cost" content={fmtUsd(c)} />
              <Action.CopyToClipboard title="Copy Model ID" content={m.model} />
              <Action.OpenInBrowser
                title="Price My Real Usage (LLM Prices Pro)"
                icon={Icon.Calculator}
                url={proUrl()}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
