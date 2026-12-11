import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from '@raycast/api';
import { FormValidation, useCachedPromise, useForm } from '@raycast/utils';
import {
  fetchModels,
  formatPps,
  formatUsd,
  getModelOffers,
  type ModelRecord,
} from './lib/api';

interface EstimateResultsProps {
  model: ModelRecord;
  durationSeconds: number;
  clipCount: number;
  resolution: string;
  offerType: 'all' | 'retail' | 'api';
  verifiedAt: string;
}

const WHOLE_POSITIVE_INT = /^[1-9]\d*$/;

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

interface CalculatorFormValues {
  modelSlug: string;
  durationSeconds: string;
  clipCount: string;
  resolution: string;
  offerType: string;
}

function validateWholePositiveNumber(
  raw: string | undefined,
  label: string,
  max: number,
): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return `${label} is required.`;
  }
  if (!WHOLE_POSITIVE_INT.test(trimmed)) {
    return `Enter a whole positive number for ${label.toLowerCase()} (e.g., 5 or 10).`;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < 1 || parsed > max) {
    return `${label} must be between 1 and ${max}.`;
  }
  return undefined;
}

export default function ClipCalculatorCommand() {
  const { push } = useNavigation();
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchModels);

  const activeModels = (data?.models ?? []).filter((m) => m.status === 'active');

  const { handleSubmit, itemProps } = useForm<CalculatorFormValues>({
    initialValues: {
      modelSlug: 'seedance-2-5',
      durationSeconds: '10',
      clipCount: '1',
      resolution: '1080p',
      offerType: 'all',
    },
    validation: {
      modelSlug: FormValidation.Required,
      durationSeconds: (value) => validateWholePositiveNumber(value, 'Clip duration', 600),
      clipCount: (value) => validateWholePositiveNumber(value, 'Clip count', 10000),
    },
    onSubmit(values) {
      const durationSeconds = Number.parseInt(values.durationSeconds.trim(), 10);
      const clipCount = Number.parseInt(values.clipCount.trim(), 10);

      const model = activeModels.find((m) => m.slug === values.modelSlug);
      if (!model) {
        showToast({
          style: Toast.Style.Failure,
          title: 'Model not loaded',
          message: 'Select a loaded AI video model or retry fetching live rates.',
        });
        return;
      }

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
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Calculate Verified Clip Cost" icon={Icon.Calculator} onSubmit={handleSubmit} />
          <Action
            title="Refresh Live Rates"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          <Action.OpenInBrowser title="Open AIVideoWatch Calculator" url="https://aivideowatch.com/calculator" />
        </ActionPanel>
      }
    >
      <Form.Description
        title="AIVideoWatch Clip Cost Calculator"
        text={
          error && !data
            ? `Failed to load live rates (${error.message}). Press Cmd+R or choose Refresh Live Rates from the Action Panel to retry.`
            : 'Compute real USD budgets using verified output-second ($/sec) rates across 90 AI video platforms. Zero API key required.'
        }
      />
      <Form.Dropdown title="AI Video Model" {...itemProps.modelSlug}>
        {activeModels.map((m) => (
          <Form.Dropdown.Item
            key={m.slug}
            value={m.slug}
            title={`${m.name} (${m.creatorCompany})`}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="Clip Duration (Whole Seconds)"
        placeholder="e.g. 5, 10, 15"
        {...itemProps.durationSeconds}
      />
      <Form.TextField
        title="Clip Count"
        placeholder="e.g. 1, 10, 50"
        {...itemProps.clipCount}
      />
      <Form.Dropdown title="Resolution" {...itemProps.resolution}>
        <Form.Dropdown.Item value="1080p" title="1080p (Full HD)" />
        <Form.Dropdown.Item value="720p" title="720p (HD)" />
        <Form.Dropdown.Item value="480p" title="480p (SD)" />
        <Form.Dropdown.Item value="4k" title="4K (Ultra HD)" />
        <Form.Dropdown.Item value="any" title="Any Available Resolution" />
      </Form.Dropdown>
      <Form.Dropdown title="Billing Type" {...itemProps.offerType}>
        <Form.Dropdown.Item value="all" title="All (Retail + API)" />
        <Form.Dropdown.Item value="retail" title="Subscription / Retail Only" />
        <Form.Dropdown.Item value="api" title="Pay-Per-Second API Only" />
      </Form.Dropdown>
    </Form>
  );
}
