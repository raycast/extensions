import { Action, ActionPanel, Color, Icon, List } from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { useMemo, useState } from 'react';
import { fetchPricing, formatPps, formatUsd, type ToolRecord } from './lib/api';

function buildToolMarkdown(tool: ToolRecord): string {
  const lines = [
    `# ${tool.name}`,
    tool.verdictBluf ? `\n${tool.verdictBluf}` : '',
    '',
    '### Anti-Deception & Billing Audit',
    `- **Entry-Tier Lock:** ${tool.hasEntryTierLock ? `Flagged (${tool.entryTierLockSummary ?? 'headline tier restricts flagship access'})` : 'None detected'}`,
    `- **Paid Tier Watermark:** ${tool.watermarkPaidTier}`,
    `- **Commercial Rights (Paid):** ${tool.commercialRightsPaid ? 'Yes' : 'No'}`,
    `- **Credit Rollover:** ${tool.creditRolloverPolicy}`,
  ];

  if (tool.plans.length > 0) {
    lines.push('', '### Verified Plans');
    for (const plan of tool.plans.slice(0, 5)) {
      const price = plan.isFree ? 'Free' : `${formatUsd(plan.monthlyPriceUsd)}/mo`;
      const credits = plan.monthlyCredits != null ? ` · ${plan.monthlyCredits.toLocaleString()} cr` : '';
      lines.push(`- **${plan.name}**: ${price}${credits}`);
    }
  }

  return lines.join('\n');
}

export default function SearchPlatformsCommand() {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchPricing);
  const [category, setCategory] = useState<string>('all');

  const platforms = useMemo(() => {
    const tools = data?.tools ?? [];
    return tools
      .filter((t) => t.status === 'active')
      .filter((t) => category === 'all' || t.categorySlug === category)
      .sort((a, b) => (b.valueScore ?? -1) - (a.valueScore ?? -1));
  }, [data, category]);

  const activePlatformCount = useMemo(
    () => (data?.tools ?? []).filter((t) => t.status === 'active').length,
    [data]
  );

  const showErrorView = Boolean(error && !data);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!showErrorView}
      searchBarPlaceholder={
        activePlatformCount > 0
          ? `Search ${activePlatformCount} AI video platforms by name, category, or billing model...`
          : 'Search AI video platforms by name, category, or billing model...'
      }
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by category" value={category} onChange={setCategory}>
          <List.Dropdown.Item title={activePlatformCount > 0 ? `All Categories (${activePlatformCount} Platforms)` : 'All Categories'} value="all" />
          <List.Dropdown.Item title="Multi-Model Aggregators" value="multi-model-aggregators" />
          <List.Dropdown.Item title="Pay-Per-Second APIs" value="ai-video-apis" />
          <List.Dropdown.Item title="AI Video Studios" value="ai-video-studios" />
          <List.Dropdown.Item title="Hybrid Creative Suites" value="hybrid-creative-suites" />
          <List.Dropdown.Item title="Avatar & UGC Editors" value="ai-avatar-and-ugc-tools" />
        </List.Dropdown>
      }
    >
      {showErrorView ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Load AI Video Platforms"
          description={error?.message || 'Unable to reach AIVideoWatch API. Check your connection and retry.'}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.OpenInBrowser title="Open AIVideoWatch in Browser" url="https://aivideowatch.com/tools" />
            </ActionPanel>
          }
        />
      ) : (
        platforms.map((tool) => (
          <List.Item
            key={tool.slug}
            title={tool.name}
            subtitle={tool.valueScore != null ? `Score ${tool.valueScore.toFixed(1)}` : undefined}
            keywords={[tool.slug, tool.company, tool.categoryName, tool.billingModel]}
            accessories={[
              ...(tool.hasEntryTierLock
                ? [{ icon: { source: Icon.ExclamationMark, tintColor: Color.Orange }, tooltip: 'Entry-Tier Lock Flagged' }]
                : []),
              {
                text:
                  tool.effectiveCostPerSec1080pUsd != null
                    ? formatPps(tool.effectiveCostPerSec1080pUsd)
                    : tool.apiMinCostPerSecUsd != null
                      ? `API ${formatPps(tool.apiMinCostPerSecUsd)}`
                      : '—',
              },
            ]}
            detail={
              <List.Item.Detail
                markdown={buildToolMarkdown(tool)}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Category" text={tool.categoryName} />
                    <List.Item.Detail.Metadata.Label
                      title="Value Score"
                      text={tool.valueScore != null ? `${tool.valueScore.toFixed(1)} / 100` : 'Unscored'}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Entry Paid Tier"
                      text={
                        tool.entryPaidMonthlyUsd != null
                          ? `${tool.entryPaidTierName ?? 'Paid'} (${formatUsd(tool.entryPaidMonthlyUsd)}/mo)`
                          : 'Pay-As-You-Go / Free'
                      }
                    />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label
                      title="Effective 1080p $/sec"
                      text={formatPps(tool.effectiveCostPerSec1080pUsd)}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="Effective 720p $/sec"
                      text={formatPps(tool.effectiveCostPerSec720pUsd)}
                    />
                    <List.Item.Detail.Metadata.Label
                      title="API Min $/sec"
                      text={tool.apiAvailable ? formatPps(tool.apiMinCostPerSecUsd) : 'No public API'}
                    />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.TagList title="Audit Flags">
                      <List.Item.Detail.Metadata.TagList.Item
                        text={tool.hasEntryTierLock ? 'Entry-Tier Lock' : 'Clean Access'}
                        color={tool.hasEntryTierLock ? Color.Orange : Color.Green}
                      />
                      <List.Item.Detail.Metadata.TagList.Item
                        text={`${tool.modelsHostedCount} models`}
                        color={Color.Blue}
                      />
                    </List.Item.Detail.Metadata.TagList>
                    <List.Item.Detail.Metadata.Label title="Verified" text={tool.verifiedAt} />
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Audit on AIVideoWatch" url={tool.canonicalUrl} />
                <Action.OpenInBrowser title="Open Official Pricing Page" url={tool.pricingUrl} />
                <Action.CopyToClipboard
                  title="Copy Verified Platform Summary"
                  content={`${tool.name}: 1080p ${formatPps(tool.effectiveCostPerSec1080pUsd)}, API ${formatPps(tool.apiMinCostPerSecUsd)}, Value Score ${tool.valueScore ?? 'N/A'} — ${tool.canonicalUrl}`}
                />
                <Action title="Refresh Pricing" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
