import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBacklinksOverview } from "../lib/api";
import { formatNumber, toCsv } from "../lib/format";
import { ErrorEmptyView } from "../lib/views";

export function BacklinksList(props: { projectId: string; target: string }) {
  const { data, isLoading, error } = useCachedPromise(getBacklinksOverview, [props.projectId, props.target]);
  const summary = data?.summary;
  const domains = data?.referringDomains ?? [];

  return (
    <List isLoading={isLoading} navigationTitle={`Backlinks for ${props.target}`} searchBarPlaceholder="Filter domains">
      {error ? (
        <ErrorEmptyView error={error} />
      ) : (
        <>
          {summary && (
            <List.Section title="Summary">
              <List.Item icon={Icon.Link} title="Backlinks" accessories={[{ text: formatNumber(summary.backlinks) }]} />
              <List.Item
                icon={Icon.Globe}
                title="Referring Domains"
                accessories={[{ text: formatNumber(summary.referringDomains) }]}
              />
              <List.Item
                icon={Icon.Document}
                title="Referring Pages"
                accessories={[{ text: formatNumber(summary.referringPages) }]}
              />
              <List.Item icon={Icon.BarChart} title="Rank" accessories={[{ text: formatNumber(summary.rank) }]} />
            </List.Section>
          )}
          <List.Section
            title="Top Referring Domains"
            subtitle={domains.length > 0 ? String(domains.length) : undefined}
          >
            {domains.map((domain) => (
              <List.Item
                key={domain.domain}
                icon={{ source: `https://www.google.com/s2/favicons?domain=${domain.domain}&sz=64` }}
                title={domain.domain}
                accessories={[
                  { text: `${formatNumber(domain.backlinks)} links`, tooltip: "Backlinks from this domain" },
                  { text: `rank ${formatNumber(domain.rank)}`, tooltip: "Domain rank" },
                ]}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser url={`https://${domain.domain}`} />
                    <Action.CopyToClipboard title="Copy Domain" content={domain.domain} />
                    <Action.CopyToClipboard
                      title="Copy All as CSV"
                      shortcut={Keyboard.Shortcut.Common.Copy}
                      content={toCsv(domains, ["domain", "backlinks", "referringPages", "rank"])}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
