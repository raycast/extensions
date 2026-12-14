import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { preferences } from "../utils/preferences";
import { isOutdatedSnapshotDirty, outdatedChangedAt } from "../utils/outdated-dirty";
import { brewFetchOutdated } from "../utils/brew/fetch";
import { brewFetchServices } from "../utils/brew/services";
import {
  isSummaryFresh,
  packagesTooltip,
  pinnedTooltip,
  readFailure,
  summarizeBrew,
  WIDGET_BREW_ENV,
  type BrewWidgetSummary,
} from "../utils/brew/widget-summary";
import { loadSavedSummary, openCommandFromWidget, saveSummary } from "../utils/brew/widget-cache";

// A widget run stops after 30 seconds; both reads take a few seconds.
const READ_TIMEOUT_MS = 20_000;
// Set by Refresh, so a press always reads Homebrew again.
let skipFreshnessCheck = false;

async function readSummary(): Promise<BrewWidgetSummary> {
  const force = skipFreshnessCheck;
  skipFreshnessCheck = false;
  const greedy = Boolean(preferences.greedyUpgrades);
  const brewPath = preferences.customBrewPath ?? "";

  // Raycast starts the widget each time the card is shown. Within a few
  // minutes of the last read, show that read instead of starting brew again.
  const saved = loadSavedSummary();
  const now = Date.now();
  const context = {
    now,
    greedy,
    brewPath,
    snapshotDirty: isOutdatedSnapshotDirty(),
    outdatedChangedAt: outdatedChangedAt(),
  };
  if (!force && isSummaryFresh(saved, context)) {
    return saved.summary;
  }

  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  try {
    const [outdated, services] = await Promise.all([
      brewFetchOutdated(greedy, signal, true, WIDGET_BREW_ENV),
      // The upgrade counts still help when only the services list fails.
      brewFetchServices(signal, WIDGET_BREW_ENV).catch(() => undefined),
    ]);
    // Dated from the start of the read: an upgrade that finishes while the
    // reads run is then later than the summary, and the next card reads again.
    const summary = summarizeBrew(outdated, services, now);
    saveSummary({ greedy, brewPath, summary });
    return summary;
  } catch (error) {
    throw readFailure(error, signal);
  }
}

function lastCheckedTooltip(summary: BrewWidgetSummary, extra?: string): string {
  const checked = new Date(summary.checkedAt);
  // A time alone would read as today for a value kept from an earlier day.
  const sameDay = checked.toDateString() === new Date().toDateString();
  const when = checked.toLocaleString(
    [],
    sameDay ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" },
  );
  return [`Couldn't refresh. Last checked ${when}`, extra].filter(Boolean).join(" · ");
}

export default function HomebrewWidget() {
  // No toast: failures show on the card, as a stale value or the empty state.
  const { data, isLoading, error, revalidate } = useCachedPromise(readSummary, [], { onError: () => {} });
  const isStale = Boolean(error);
  const tooltip = (summary: BrewWidgetSummary, extra?: string) =>
    isStale ? lastCheckedTooltip(summary, extra) : extra;

  const showUpgrades = (
    <Action title="Show Upgrades" icon={Icon.ArrowUpCircle} onAction={() => openCommandFromWidget("outdated")} />
  );
  const manageServices = (
    <Action title="Manage Services" icon={Icon.Gear} onAction={() => openCommandFromWidget("manage-services")} />
  );
  const refresh = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      onAction={() => {
        skipFreshnessCheck = true;
        return revalidate();
      }}
    />
  );

  const outdatedActions = (
    <ActionPanel>
      {showUpgrades}
      {refresh}
    </ActionPanel>
  );

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {showUpgrades}
          {manageServices}
          {refresh}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Couldn't Read Homebrew" subtitle="Open Show Upgrades for details" />
      {/* Narrow cards show only the first item, so the total leads. */}
      {data && (
        <Widget.Stats.Item
          id="packages"
          title="Outdated Packages"
          value={String(data.formulae + data.casks)}
          isStale={isStale}
          tooltip={tooltip(data, packagesTooltip(data))}
          actions={outdatedActions}
        />
      )}
      {data && (
        <Widget.Stats.Item
          id="formulae"
          title="Outdated Formulae"
          value={String(data.formulae)}
          isStale={isStale}
          tooltip={tooltip(data, pinnedTooltip(data.pinnedFormulae))}
          actions={outdatedActions}
        />
      )}
      {data && (
        <Widget.Stats.Item
          id="casks"
          title="Outdated Casks"
          value={String(data.casks)}
          isStale={isStale}
          tooltip={tooltip(data, pinnedTooltip(data.pinnedCasks))}
          actions={outdatedActions}
        />
      )}
      {data?.services && (
        <Widget.Stats.Item
          id="services"
          title="Services Running"
          value={`${data.services.running} of ${data.services.total}`}
          isStale={isStale}
          tooltip={tooltip(data)}
          actions={
            <ActionPanel>
              {manageServices}
              {refresh}
            </ActionPanel>
          }
        />
      )}
    </Widget.Stats>
  );
}
