import { Action, ActionPanel, Detail, Icon, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ATTRIBUTION, ApiError, BASE_URL, ZipSalesTax, formatPct, getZipSalesTax } from "./api";

function markdownFor(data: ZipSalesTax): string {
  const stateOnly = data.accuracy === "state_only";
  const lines = [
    `# ${formatPct(data.rate_pct)} in ${data.zip}, ${data.state_code}${stateOnly ? " (state rate only)" : ""}`,
    "",
  ];
  if (stateOnly && data.avg_combined_sales_tax_pct !== undefined) {
    lines.push(
      `Local taxes are not included for this state. The average combined rate in ${data.state} is ${formatPct(data.avg_combined_sales_tax_pct)}.`,
      "",
    );
  }
  if (data.mixed) {
    lines.push("This ZIP crosses a tax boundary. Each rate below shows the part of the ZIP it covers.", "");
  }
  // One short two-column table per area, so the rates stay readable next to the metadata panel.
  for (const rate of data.rates) {
    const share = rate.share ?? rate.land_share;
    const shareText =
      data.rates.length > 1 && share !== null && share !== undefined ? `, ${Math.round(share * 100)}% of the ZIP` : "";
    lines.push(`**${rate.jurisdiction || data.state}**${shareText}`, "", "| Part | Rate |", "| --- | --- |");
    lines.push(`| State | ${formatPct(rate.state_rate_pct)} |`);
    if (!stateOnly) {
      lines.push(
        `| County | ${formatPct(rate.county_rate_pct)} |`,
        `| City | ${formatPct(rate.city_rate_pct)} |`,
        `| District | ${formatPct(rate.special_rate_pct)} |`,
      );
      if (rate.local_rate_pct !== undefined) lines.push(`| Local total | ${formatPct(rate.local_rate_pct)} |`);
    }
    lines.push(`| **Combined** | **${formatPct(rate.combined_rate_pct)}** |`, "");
  }
  if (data.accuracy_note) lines.push(`**Accuracy:** ${data.accuracy_note}`, "");
  if (data.note) lines.push(data.note, "");
  lines.push(`[${ATTRIBUTION}](${BASE_URL})`);
  return lines.join("\n");
}

export default function Command(props: LaunchProps<{ arguments: Arguments.SalesTaxByZip }>) {
  const zip = props.arguments.zip.trim();
  const { data, isLoading, error, revalidate } = usePromise(getZipSalesTax, [zip], {
    failureToastOptions: { title: "Could not look up this ZIP" },
  });

  if (error && !data) {
    const message = error instanceof ApiError ? error.message : error.message || String(error);
    return (
      <Detail
        isLoading={isLoading}
        markdown={`# No rate for ${zip}\n\n${message}`}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Detail
      isLoading={isLoading}
      markdown={data ? markdownFor(data) : ""}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Rate" text={formatPct(data.rate_pct)} />
            <Detail.Metadata.Label title="State" text={`${data.state} (${data.state_code})`} />
            <Detail.Metadata.Label title="Local Taxes Included" text={data.local_taxes_included ? "Yes" : "No"} />
            {data.accuracy ? <Detail.Metadata.Label title="Accuracy" text={data.accuracy} /> : null}
            {data.rates_as_of ? <Detail.Metadata.Label title="Rates As Of" text={data.rates_as_of} /> : null}
            <Detail.Metadata.Separator />
            {(data.sources || []).slice(0, 3).map((source, index) => (
              <Detail.Metadata.Link
                key={source}
                title={index === 0 ? "Sources" : ""}
                target={source}
                text={new URL(source).hostname}
              />
            ))}
            <Detail.Metadata.Link title="Data" target={BASE_URL} text="ReceiptEdit" />
          </Detail.Metadata>
        ) : null
      }
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Rate" content={String(data.rate_pct)} />
            <Action.CopyToClipboard
              title="Copy Summary"
              icon={Icon.Text}
              content={`${data.zip} ${data.state_code}: ${formatPct(data.rate_pct)} sales tax. ${ATTRIBUTION}`}
            />
            <Action.OpenInBrowser
              title="Open Sales Tax Page"
              url={`${BASE_URL}/sales-tax/${data.state.toLowerCase().replace(/\s+/g, "-")}`}
            />
          </ActionPanel>
        ) : null
      }
    />
  );
}
