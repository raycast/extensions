import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  fetchWarrantyCliffs,
  WARRANTY_CATEGORY_LABELS,
  WarrantyCliffRecord,
} from "./api";

function buildWarrantyMarkdown(record: WarrantyCliffRecord): string {
  const trapsList =
    record.key_traps_or_rates && record.key_traps_or_rates.length > 0
      ? record.key_traps_or_rates.map((t) => `- ${t}`).join("\n")
      : "- None listed";
  return [
    `## ${record.brand_or_entity}`,
    "",
    record.summary,
    "",
    "### Key Clauses / Traps / Rates",
    trapsList,
    "",
    "---",
    "",
    `**PDF SHA-256:** \`${record.pdf_sha256 || "N/A"}\``,
    `**Verified (UTC):** \`${record.verified_utc_date}\``,
  ].join("\n");
}

function buildWarrantyProof(record: WarrantyCliffRecord): string {
  return [
    `**${record.brand_or_entity}** (${record.vault})`,
    `- Summary: ${record.summary}`,
    `- Clauses: ${(record.key_traps_or_rates ?? []).join("; ")}`,
    `- PDF SHA-256: \`${record.pdf_sha256}\``,
    `- Original PDF: ${record.pdf_url}`,
    `- Analysis: ${record.source_url}`,
    `- Verified (UTC): ${record.verified_utc_date}`,
  ].join("\n");
}

export default function CheckWarrantyCliffsCommand() {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");

  const { data, isLoading, error, revalidate } = usePromise(
    async (category: string, query: string) =>
      fetchWarrantyCliffs(category, query),
    [selectedCategory, searchText],
  );

  const records = data?.records ?? [];

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && records.length > 0}
      filtering={false}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search 362 OEM warranty cliffs & tariff PDFs (BYD, Daikin, Tesla, marinas...)"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Category"
          value={selectedCategory}
          onChange={setSelectedCategory}
        >
          <List.Dropdown.Item
            title={`All Categories (${data?.indexed_total ?? 0})`}
            value="all"
          />
          <List.Dropdown.Section title="PDF Vault Categories">
            {Object.entries(WARRANTY_CATEGORY_LABELS).map(([cat, label]) => (
              <List.Dropdown.Item key={cat} title={label} value={cat} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Failed to Load Warranty Vaults"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => revalidate()}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title="OEM Warranty Cliffs & Official Tariff PDFs"
          subtitle={
            data
              ? `Showing ${records.length} of ${data.total_matched} · ${data.vault_count} PDF vaults · Snapshot ${data.latest_snapshot_utc} UTC`
              : undefined
          }
        >
          {records.map((record, idx) => (
            <List.Item
              key={`${record.vault}-${record.brand_or_entity}-${idx}`}
              icon={{ source: Icon.Document, tintColor: Color.Orange }}
              title={record.brand_or_entity}
              accessories={[
                {
                  tag: {
                    value:
                      WARRANTY_CATEGORY_LABELS[record.category] ??
                      record.category,
                    color: Color.Orange,
                  },
                },
              ]}
              detail={
                <List.Item.Detail
                  markdown={buildWarrantyMarkdown(record)}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label
                        title="Category"
                        text={
                          WARRANTY_CATEGORY_LABELS[record.category] ??
                          record.category
                        }
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Vault"
                        text={record.vault}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Verified UTC"
                        text={record.verified_utc_date}
                      />
                      {record.key_traps_or_rates &&
                        record.key_traps_or_rates.length > 0 && (
                          <List.Item.Detail.Metadata.TagList title="Clauses">
                            {record.key_traps_or_rates
                              .slice(0, 6)
                              .map((trap, i) => (
                                <List.Item.Detail.Metadata.TagList.Item
                                  key={`${trap}-${i}`}
                                  text={trap}
                                  color={Color.Red}
                                />
                              ))}
                          </List.Item.Detail.Metadata.TagList>
                        )}
                      <List.Item.Detail.Metadata.Label
                        title="PDF SHA-256"
                        text={
                          record.pdf_sha256
                            ? `${record.pdf_sha256.slice(0, 24)}...`
                            : "N/A"
                        }
                      />
                      <List.Item.Detail.Metadata.Separator />
                      {record.pdf_url && (
                        <List.Item.Detail.Metadata.Link
                          title="Original PDF"
                          target={record.pdf_url}
                          text="Open OEM PDF"
                        />
                      )}
                      <List.Item.Detail.Metadata.Link
                        title="Analysis Page"
                        target={record.source_url}
                        text="Open Vault Page"
                      />
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  {record.pdf_url ? (
                    <Action.OpenInBrowser
                      title="Open Original OEM PDF"
                      url={record.pdf_url}
                    />
                  ) : null}
                  <Action.OpenInBrowser
                    title="Open Analysis Page"
                    url={record.source_url}
                  />
                  <Action.CopyToClipboard
                    title="Copy Warranty Cliff Proof"
                    content={buildWarrantyProof(record)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  {record.pdf_sha256 ? (
                    <Action.CopyToClipboard
                      title="Copy PDF SHA-256"
                      content={record.pdf_sha256}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                    />
                  ) : null}
                  <Action
                    title="Refresh Vaults"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => revalidate()}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
