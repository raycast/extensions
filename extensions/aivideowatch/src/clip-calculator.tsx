import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from '@raycast/api';
import { useEffect, useState } from 'react';
import {
  fetchModels,
  formatPps,
  formatUsd,
  getModelOffers,
  type ModelRecord,
  type ModelsResponse,
} from './lib/api';

interface EstimateResultsProps {
  model: ModelRecord;
  durationSeconds: number;
  clipCount: number;
  resolution: string;
  offerType: 'all' | 'retail' | 'api';
  verifiedAt: string;
}

function ClipEstimateResults({
  model,
  durationSeconds,
  clipCount,
  resolution,
  offerType,
  verifiedAt,
}: EstimateResultsProps) {
  const totalSeconds = durationSeconds * clipCount;
  let offers = getModelOffers(model, offerType, resolution);
  let fallbackUsed = false;
  if (offers.length === 0 && resolution !== 'any') {
    offers = getModelOffers(model, offerType, 'any');
    fallbackUsed = offers.length > 0;
  }

  return (
    <List
      navigationTitle={`${model.name} · ${clipCount}×${durationSeconds}s (${resolution})`}
      searchBarPlaceholder="Filter verified platform estimates..."
    >
      {offers.length === 0 ? (
        <List.EmptyView
          icon={Icon.Calculator}
          title={`No verified rates published yet for ${model.name}`}
          description={`AIVideoWatch is tracking incoming providers for ${model.name}. Check the live model page for updates.`}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Live Tracker on AIVideoWatch" url={model.canonicalUrl} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={`${model.name} — ${totalSeconds}s Total (${clipCount} clip${clipCount > 1 ? 's' : ''} × ${durationSeconds}s)`}
          subtitle={
            fallbackUsed
              ? `No exact ${resolution} offers — showing cheapest verified resolutions (verified ${verifiedAt})`
              : `Verified ${verifiedAt}`
          }
        >
          {offers.map((offer, idx) => {
            const clipCost = offer.pricePerSecondUsd * durationSeconds;
            const totalCost = offer.pricePerSecondUsd * totalSeconds;
            const medianTotal =
              model.medianRetailPpsUsd != null ? model.medianRetailPpsUsd * totalSeconds : null;
            const savings = medianTotal != null ? Math.max(0, medianTotal - totalCost) : null;

            return (
              <List.Item
                key={`${offer.offerType}-${offer.toolSlug}-${offer.resolution}-${idx}`}
                icon={idx === 0 ? Icon.CheckCircle : Icon.Coins}
                title={offer.toolName}
                subtitle={`${offer.resolution} · ${offer.offerType.toUpperCase()} · ${formatPps(offer.pricePerSecondUsd)}`}
                accessories={[
                  ...(offer.isEntryTierLocked
                    ? [{ tag: { value: 'Entry-Tier Lock', color: Color.Orange } }]
                    : []),
                  ...(savings != null && savings > 0.05
                    ? [{ tag: { value: `Save ${formatUsd(savings)}`, color: Color.Green } }]
                    : []),
                  {
                    tag: {
                      value: `${formatUsd(totalCost)} total`,
                      color: idx === 0 ? Color.Green : Color.Blue,
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser
                      title="Open Platform Audit"
                      url={`https://aivideowatch.com/tools/${offer.toolSlug}`}
                    />
                    <Action.OpenInBrowser title="Open Model Page" url={model.canonicalUrl} />
                    <Action.CopyToClipboard
                      title="Copy Cost Breakdown"
                      content={`${model.name} on ${offer.toolName} (${offer.resolution}, ${offer.offerType}): ${formatUsd(clipCost)}/clip · ${formatUsd(totalCost)} for ${clipCount}×${durationSeconds}s (${formatPps(offer.pricePerSecondUsd)}) — verified via ${model.canonicalUrl}`}
                    />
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

export default function ClipCalculatorCommand() {
  const { push } = useNavigation();
  const [data, setData] = useState<ModelsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchModels()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        showToast({
          style: Toast.Style.Failure,
          title: 'Failed to load AIVideoWatch models',
          message: err instanceof Error ? err.message : String(err),
        });
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeModels = (data?.models ?? []).filter((m) => m.status === 'active');

  function handleSubmit(values: {
    modelSlug: string;
    durationSeconds: string;
    clipCount: string;
    resolution: string;
    offerType: string;
  }) {
    const model = activeModels.find((m) => m.slug === values.modelSlug);
    if (!model) {
      showToast({ style: Toast.Style.Failure, title: 'Please select a model' });
      return;
    }

    const durationSeconds = Math.max(1, Number.parseInt(values.durationSeconds, 10) || 10);
    const clipCount = Math.max(1, Number.parseInt(values.clipCount, 10) || 1);

    push(
      <ClipEstimateResults
        model={model}
        durationSeconds={durationSeconds}
        clipCount={clipCount}
        resolution={values.resolution}
        offerType={values.offerType as 'all' | 'retail' | 'api'}
        verifiedAt={data?.meta.lastVerifiedAt ?? ''}
      />,
    );
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Calculate Verified Clip Cost" icon={Icon.Calculator} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Open AIVideoWatch Calculator" url="https://aivideowatch.com" />
        </ActionPanel>
      }
    >
      <Form.Description
        title="AIVideoWatch Clip Cost Calculator"
        text="Compute real USD budgets using verified output-second ($/sec) rates across 90 AI video platforms. Zero API key required."
      />
      <Form.Dropdown id="modelSlug" title="AI Video Model" defaultValue="seedance-2-5">
        {activeModels.map((m) => (
          <Form.Dropdown.Item
            key={m.slug}
            value={m.slug}
            title={`${m.name} (${m.creatorCompany})`}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="durationSeconds"
        title="Clip Duration (Seconds)"
        defaultValue="10"
        placeholder="10"
      />
      <Form.TextField id="clipCount" title="Clip Count" defaultValue="1" placeholder="1" />
      <Form.Dropdown id="resolution" title="Resolution" defaultValue="1080p">
        <Form.Dropdown.Item value="1080p" title="1080p (Full HD)" />
        <Form.Dropdown.Item value="720p" title="720p (HD)" />
        <Form.Dropdown.Item value="480p" title="480p (SD)" />
        <Form.Dropdown.Item value="4k" title="4K (Ultra HD)" />
        <Form.Dropdown.Item value="any" title="Any Available Resolution" />
      </Form.Dropdown>
      <Form.Dropdown id="offerType" title="Billing Type" defaultValue="all">
        <Form.Dropdown.Item value="all" title="All (Retail + API)" />
        <Form.Dropdown.Item value="retail" title="Subscription / Retail Only" />
        <Form.Dropdown.Item value="api" title="Pay-Per-Second API Only" />
      </Form.Dropdown>
    </Form>
  );
}