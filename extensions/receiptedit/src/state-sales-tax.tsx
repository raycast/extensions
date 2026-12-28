import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ATTRIBUTION, ApiError, BASE_URL, SalesTaxState, StateSummary, formatPct, getState, listStates } from "./api";

function errorText(error: Error): string {
  return error instanceof ApiError ? error.message : error.message || String(error);
}

function stateMarkdown(data: SalesTaxState): string {
  const lines = [
    `# ${data.state} Sales Tax`,
    "",
    `**State rate:** ${formatPct(data.state_sales_tax_pct)}  `,
    `**Average combined rate (state plus local):** ${formatPct(data.avg_combined_sales_tax_pct)}`,
    "",
  ];
  if (data.rate_note) lines.push(data.rate_note, "");
  if (data.average_rate_note) lines.push(data.average_rate_note, "");
  if (data.grocery_tax_note) lines.push("## Groceries", "", data.grocery_tax_note, "");
  if (data.lodging_tax_note) lines.push("## Lodging", "", data.lodging_tax_note, "");
  lines.push(`[${ATTRIBUTION}](${BASE_URL})`);
  return lines.join("\n");
}

function StateDetail({ summary }: { summary: StateSummary }) {
  const { data, isLoading, error, revalidate } = usePromise(getState, [summary.slug], {
    failureToastOptions: { title: `Could not load ${summary.name}` },
  });
  const pageUrl = data?.source || `${BASE_URL}/sales-tax/${summary.slug}`;
  const markdown = data
    ? stateMarkdown(data)
    : error && !isLoading
      ? `# Could not load ${summary.name}\n\n${errorText(error)}\n\nPress Retry to try again.`
      : "";
  return (
    <Detail
      navigationTitle={summary.name}
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="State Rate" text={formatPct(data.state_sales_tax_pct)} />
            <Detail.Metadata.Label title="Average Combined" text={formatPct(data.avg_combined_sales_tax_pct)} />
            {data.grocery_tax_status ? (
              <Detail.Metadata.Label title="Groceries" text={data.grocery_tax_status} />
            ) : null}
            {data.rates_as_of ? <Detail.Metadata.Label title="Rates As Of" text={data.rates_as_of} /> : null}
            {data.top_cities && data.top_cities.length > 0 ? (
              <Detail.Metadata.TagList title="Largest Cities">
                {data.top_cities.map((city) => (
                  <Detail.Metadata.TagList.Item key={city} text={city} />
                ))}
              </Detail.Metadata.TagList>
            ) : null}
            <Detail.Metadata.Separator />
            {data.official_source ? (
              <Detail.Metadata.Link title="Official Source" target={data.official_source} text="State tax agency" />
            ) : null}
            <Detail.Metadata.Link title="Data" target={BASE_URL} text="ReceiptEdit" />
          </Detail.Metadata>
        ) : null
      }
      actions={
        <ActionPanel>
          {error && !data ? <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} /> : null}
          <Action.CopyToClipboard title="Copy State Rate" content={String(summary.state_sales_tax_pct)} />
          <Action.CopyToClipboard
            title="Copy Average Combined Rate"
            icon={Icon.Clipboard}
            content={String(summary.avg_combined_sales_tax_pct)}
          />
          <Action.OpenInBrowser title="Open Sales Tax Page" url={pageUrl} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { data, isLoading, error, revalidate } = usePromise(listStates, [], {
    failureToastOptions: { title: "Could not load sales tax rates" },
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search states by name or code">
      {error && !isLoading && !data ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load sales tax rates"
          description={errorText(error)}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : null}
      <List.Section title="2026 Sales Tax by State" subtitle="Data by ReceiptEdit">
        {(data?.states || []).map((state) => (
          <List.Item
            key={state.slug}
            title={state.name}
            subtitle={state.code}
            keywords={[state.code, state.slug]}
            accessories={[
              { text: `State ${formatPct(state.state_sales_tax_pct)}`, tooltip: "State base rate" },
              { tag: formatPct(state.avg_combined_sales_tax_pct), tooltip: "Average combined rate (state plus local)" },
            ]}
            actions={
              <ActionPanel>
                <Action.Push title="Show Details" icon={Icon.Sidebar} target={<StateDetail summary={state} />} />
                <Action.CopyToClipboard title="Copy State Rate" content={String(state.state_sales_tax_pct)} />
                <Action.OpenInBrowser title="Open Sales Tax Page" url={`${BASE_URL}/sales-tax/${state.slug}`} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
