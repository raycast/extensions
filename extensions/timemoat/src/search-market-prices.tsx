import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  fetchMarketPrices,
  formatPrice,
  MarketPriceRecord,
  TRACK_LABELS,
} from "./api";

function formatRecordCopy(record: MarketPriceRecord): string {
  const parts = [
    `${record.title} — ${formatPrice(record.price, record.currency)}`,
    `Brand: ${record.brand} | Vault: ${record.vault}`,
    record.year ? `Year: ${record.year}` : null,
    record.hours ? `Hours: ${record.hours}` : null,
    record.tax_basis ? `Tax Basis: ${record.tax_basis}` : null,
    `Verified (UTC): ${record.verified_utc_date}`,
    `Source: ${record.source_url}`,
  ];
  return parts.filter(Boolean).join("\n");
}

export default function SearchMarketPricesCommand() {
  const [selectedTrack, setSelectedTrack] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");

  const { data, isLoading, error, revalidate } = usePromise(
    async (track: string, query: string) => fetchMarketPrices(track, query),
    [selectedTrack, searchText],
  );

  const matches = data?.records ?? [];
  const totalMatches = data?.total_matched ?? 0;
  const flagships = data?.flagships;
  const showFlagships = !error && !searchText.trim();

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search 2,750+ machinery, LiFePO4, audio, cloud & travel prices..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Track"
          value={selectedTrack}
          onChange={setSelectedTrack}
        >
          <List.Dropdown.Item
            title={`All Tracks (${data?.indexed_total ?? 0})`}
            value="all"
          />
          <List.Dropdown.Section title="Market Tracks">
            {Object.entries(TRACK_LABELS).map(([trackId, label]) => (
              <List.Dropdown.Item key={trackId} title={label} value={trackId} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title="Failed to Load Market Prices"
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
        <>
          {showFlagships && flagships && (
            <List.Section title="Flagship Longitudinal Trackers">
              {flagships.cloudmarketdb &&
                (selectedTrack === "all" ||
                  selectedTrack === flagships.cloudmarketdb.track) && (
                  <List.Item
                    icon={{ source: Icon.Cloud, tintColor: Color.Blue }}
                    title={flagships.cloudmarketdb.name}
                    subtitle={`${flagships.cloudmarketdb.indexed_skus.toLocaleString("en-US")} SKUs · ${flagships.cloudmarketdb.vendors_indexed} vendors`}
                    accessories={[
                      {
                        tag: {
                          value: `${flagships.cloudmarketdb.azure_macc_eligible_count.toLocaleString("en-US")} Azure MACC`,
                          color: Color.Blue,
                        },
                      },
                      { text: flagships.cloudmarketdb.verified_utc_date },
                    ]}
                    actions={
                      <ActionPanel>
                        <Action.OpenInBrowser
                          title="Open CloudMarketDB"
                          url={flagships.cloudmarketdb.source_url}
                        />
                        <Action.CopyToClipboard
                          title="Copy Flagship Summary"
                          content={`CloudMarketDB (${flagships.cloudmarketdb.verified_utc_date}): ${flagships.cloudmarketdb.indexed_skus.toLocaleString("en-US")} indexed SKUs across ${flagships.cloudmarketdb.vendors_indexed} vendors (${flagships.cloudmarketdb.aws_public_usd_count} AWS public USD, ${flagships.cloudmarketdb.azure_macc_eligible_count} Azure MACC). ${flagships.cloudmarketdb.source_url}`}
                        />
                      </ActionPanel>
                    }
                  />
                )}
              {flagships.tourpricedb &&
                (selectedTrack === "all" ||
                  selectedTrack === flagships.tourpricedb.track) && (
                  <List.Item
                    icon={{ source: Icon.Globe, tintColor: Color.Green }}
                    title={flagships.tourpricedb.name}
                    subtitle={`${flagships.tourpricedb.total_tours.toLocaleString("en-US")} tours · ${flagships.tourpricedb.bookable_departures.toLocaleString("en-US")} bookable departures`}
                    accessories={[
                      {
                        tag: {
                          value: `$${flagships.tourpricedb.median_usd_per_day}/day median`,
                          color: Color.Green,
                        },
                      },
                      { text: flagships.tourpricedb.verified_utc_date },
                    ]}
                    actions={
                      <ActionPanel>
                        <Action.OpenInBrowser
                          title="Open TourPriceDB"
                          url={flagships.tourpricedb.source_url}
                        />
                        <Action.CopyToClipboard
                          title="Copy Flagship Summary"
                          content={`TourPriceDB (${flagships.tourpricedb.verified_utc_date}): ${flagships.tourpricedb.total_tours} tours, ${flagships.tourpricedb.bookable_departures} bookable departures, median $${flagships.tourpricedb.median_usd_per_day}/day, ${flagships.tourpricedb.t60_deals_count} T-60 deals. ${flagships.tourpricedb.source_url}`}
                        />
                      </ActionPanel>
                    }
                  />
                )}
              {flagships.slaledger &&
                (selectedTrack === "all" ||
                  selectedTrack === flagships.slaledger.track) && (
                  <List.Item
                    icon={{ source: Icon.Heartbeat, tintColor: Color.Orange }}
                    title={flagships.slaledger.name}
                    subtitle={`${flagships.slaledger.providers_monitored} cloud & AI Statuspages · ${flagships.slaledger.cadence} polling`}
                    accessories={[
                      {
                        tag: {
                          value: "Retroactive Edit Audit",
                          color: Color.Orange,
                        },
                      },
                      { text: flagships.slaledger.verified_utc_date },
                    ]}
                    actions={
                      <ActionPanel>
                        <Action.OpenInBrowser
                          title="Open SLALedger"
                          url={flagships.slaledger.source_url}
                        />
                        <Action.CopyToClipboard
                          title="Copy Flagship Summary"
                          content={`SLALedger (${flagships.slaledger.verified_utc_date}): monitors ${flagships.slaledger.providers_monitored} providers every ${flagships.slaledger.cadence} for retroactive Statuspage edits. ${flagships.slaledger.source_url}`}
                        />
                      </ActionPanel>
                    }
                  />
                )}
            </List.Section>
          )}

          <List.Section
            title="Tracked Market Records"
            subtitle={
              data
                ? `Showing ${matches.length} of ${totalMatches.toLocaleString("en-US")} matches · Snapshot ${data.latest_snapshot_utc} UTC`
                : undefined
            }
          >
            {matches.map((record, idx) => {
              const metaParts = [record.brand, record.vault];
              if (record.year) metaParts.push(String(record.year));
              if (record.hours) metaParts.push(`${record.hours}h`);
              return (
                <List.Item
                  key={`${record.vault}-${record.title}-${idx}`}
                  icon={Icon.Tag}
                  title={record.title}
                  subtitle={metaParts.join(" · ")}
                  accessories={[
                    {
                      tag: {
                        value: formatPrice(record.price, record.currency),
                        color:
                          record.price !== null
                            ? Color.Green
                            : Color.SecondaryText,
                      },
                    },
                    { text: record.verified_utc_date },
                  ]}
                  actions={
                    <ActionPanel>
                      <Action.OpenInBrowser
                        title="Open Source Site"
                        url={record.source_url}
                      />
                      <Action.CopyToClipboard
                        title="Copy Price Record"
                        content={formatRecordCopy(record)}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.CopyToClipboard
                        title="Copy Price Value"
                        content={formatPrice(record.price, record.currency)}
                      />
                      <Action
                        title="Refresh Prices"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={() => revalidate()}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        </>
      )}
    </List>
  );
}
