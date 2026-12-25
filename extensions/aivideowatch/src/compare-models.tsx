import { Action, ActionPanel, Color, Icon, List } from '@raycast/api';
import { useCachedPromise } from '@raycast/utils';
import { useMemo, useState } from 'react';
import {
  fetchModels,
  formatPps,
  formatUsd,
  getModelOffers,
  type ModelRecord,
} from './lib/api';

const FEATURED_SLUGS = new Set(['seedance-2-5', 'happywan']);

function ModelOffersView({ model }: { model: ModelRecord }) {
  const [offerFilter, setOfferFilter] = useState<'all' | 'retail' | 'api'>('all');
  const offers = useMemo(() => getModelOffers(model, offerFilter, 'any'), [model, offerFilter]);

  return (
    <List
      navigationTitle={`${model.name} — Verified Offers`}
      searchBarPlaceholder={`Filter ${model.name} providers...`}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter offer type"
          value={offerFilter}
          onChange={(v) => setOfferFilter(v as 'all' | 'retail' | 'api')}
        >
          <List.Dropdown.Item title="All (Retail + API)" value="all" />
          <List.Dropdown.Item title="Subscription / Retail" value="retail" />
          <List.Dropdown.Item title="Pay-Per-Second API" value="api" />
        </List.Dropdown>
      }
    >
      {offers.length === 0 ? (
        <List.EmptyView
          icon={Icon.Clock}
          title={`No verified offers yet for ${model.name}`}
          description={`AIVideoWatch is actively tracking ${model.name}. Open the live model page for incoming provider audits.`}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Live Tracker on AIVideoWatch" url={model.canonicalUrl} />
            </ActionPanel>
          }
        />
      ) : (
        offers.map((offer, idx) => (
          <List.Item
            key={`${offer.offerType}-${offer.toolSlug}-${offer.resolution}-${offer.audio}-${idx}`}
            title={offer.toolName}
            subtitle={`${offer.resolution} · ${offer.offerType.toUpperCase()} · ${offer.detailLabel}`}
            accessories={[
              ...(offer.isEntryTierLocked
                ? [{ tag: { value: 'Entry-Tier Lock', color: Color.Orange } }]
                : []),
              ...(offer.markupVsCheapestPct != null && offer.markupVsCheapestPct > 0
                ? [{ tag: { value: `+${offer.markupVsCheapestPct}%`, color: Color.SecondaryText } }]
                : [{ tag: { value: 'Cheapest', color: Color.Green } }]),
              { text: `${formatPps(offer.pricePerSecondUsd)} (${formatUsd(offer.pricePer10sUsd)}/10s)` },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser
                  title="Open Platform Audit"
                  url={`https://aivideowatch.com/tools/${offer.toolSlug}`}
                />
                <Action.OpenInBrowser title="Open Model Page" url={model.canonicalUrl} />
                <Action.CopyToClipboard
                  title="Copy Verified Rate"
                  content={`${model.name} on ${offer.toolName} (${offer.resolution}, ${offer.offerType}): ${formatPps(offer.pricePerSecondUsd)} — via ${model.canonicalUrl}`}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

export default function CompareModelsCommand() {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchModels);
  const [filter, setFilter] = useState<'all' | 'featured' | 'key'>('all');

  const models = useMemo(() => {
    const list = data?.models ?? [];
    const filtered = list.filter((m) => {
      if (filter === 'featured') return FEATURED_SLUGS.has(m.slug);
      if (filter === 'key') return m.isKeyModel && m.status === 'active';
      return m.status === 'active';
    });
    return [...filtered].sort((a, b) => {
      const aFeat = FEATURED_SLUGS.has(a.slug) ? 0 : 1;
      const bFeat = FEATURED_SLUGS.has(b.slug) ? 0 : 1;
      if (aFeat !== bFeat) return aFeat - bFeat;
      return b.platformCount - a.platformCount;
    });
  }, [data, filter]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={
        data
          ? `Search ${data.models.filter((m) => m.status === 'active').length} AI video models (Seedance 2.5, HappyWan, Wan 3.0...)`
          : 'Search AI video models (Seedance 2.5, HappyWan, Wan 3.0...)'
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter models"
          value={filter}
          onChange={(v) => setFilter(v as 'all' | 'featured' | 'key')}
        >
          <List.Dropdown.Item title="All Active Models" value="all" />
          <List.Dropdown.Item title="Spotlight: Seedance 2.5 & HappyWan" value="featured" />
          <List.Dropdown.Item title="Key Flagship Models" value="key" />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Load AI Video Models"
          description={error.message || 'Unable to reach AIVideoWatch API. Check your connection and retry.'}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action.OpenInBrowser title="Open AIVideoWatch in Browser" url="https://aivideowatch.com/models" />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title="Verified AI Video Models"
          subtitle={
            data
              ? `${models.length} models · Verified ${data.meta.lastVerifiedAt}`
              : 'Loading live rates...'
          }
        >
          {models.map((model) => {
            const cheapestRetail = formatPps(model.cheapestRetailPpsUsd);
            const cheapestApi = formatPps(model.cheapestApiPpsUsd);
            const spread =
              model.arbitrageSpreadMultiple != null ? `${model.arbitrageSpreadMultiple.toFixed(1)}x spread` : null;

            return (
              <List.Item
                key={model.slug}
                icon={FEATURED_SLUGS.has(model.slug) ? Icon.Stars : Icon.Video}
                title={model.name}
                subtitle={`${model.creatorCompany} · ${model.platformCount} platforms${model.maxResolution ? ` · up to ${model.maxResolution}` : ''}`}
                keywords={[model.slug, model.creatorCompany, model.family]}
                accessories={[
                  ...(spread ? [{ tag: { value: spread, color: Color.Blue } }] : []),
                  {
                    tag: {
                      value:
                        model.cheapestRetailPpsUsd != null
                          ? `Sub ${cheapestRetail}`
                          : model.cheapestApiPpsUsd != null
                            ? `API ${cheapestApi}`
                            : 'Tracking',
                      color: model.platformCount > 0 ? Color.Green : Color.SecondaryText,
                    },
                  },
                  ...(model.cheapestApiPpsUsd != null ? [{ text: `API ${cheapestApi}` }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Inspect Verified Platform Offers"
                      icon={Icon.List}
                      target={<ModelOffersView model={model} />}
                    />
                    <Action.OpenInBrowser title="Open on AIVideoWatch" url={model.canonicalUrl} />
                    <Action.CopyToClipboard
                      title="Copy Model Summary"
                      content={`${model.name} (${model.creatorCompany}): Sub from ${cheapestRetail} (${model.cheapestRetailToolName ?? 'N/A'}), API from ${cheapestApi} (${model.cheapestApiToolName ?? 'N/A'}) — ${model.canonicalUrl}`}
                    />
                    <Action title="Refresh Rates" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
