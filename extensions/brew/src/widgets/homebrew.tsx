import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { preferences } from "../utils/preferences";
import { homebrewChangedAt } from "../utils/brew/widget-invalidation";
import { readBrewSummary } from "../utils/brew/widget-read";
import { isSummaryFresh, packagesTooltip, pinnedTooltip, type BrewWidgetSummary } from "../utils/brew/widget-summary";
import { loadSavedSummary, openCommandFromWidget, saveSummary } from "../utils/brew/widget-cache";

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
  if (!force && isSummaryFresh(saved, { now, greedy, brewPath, homebrewChangedAt: homebrewChangedAt() })) {
    return saved.summary;
  }

  // If this read fails, the card marks the older counts as out of date; the
  // next card must not show them as fresh again.
  if (force && saved) saveSummary({ ...saved, reusable: false });

  const previous = saved && saved.brewPath === brewPath ? saved.summary : undefined;
  const { summary, complete } = await readBrewSummary({ greedy, startedAt: now, previous });
  // Saved even without the services list, so an older read can't come back;
  // the next card then reads again.
  saveSummary({ greedy, brewPath, reusable: complete, summary });
  return summary;
}

function lastCheckedTooltip(checkedAt: number, extra?: string): string {
  const checked = new Date(checkedAt);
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
    isStale ? lastCheckedTooltip(summary.checkedAt, extra) : extra;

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
      {error && !isLoading ? (
        <Widget.EmptyState title="Couldn't Read Homebrew" subtitle="Open Show Upgrades for details" />
      ) : (
        <Widget.EmptyState title="Reading Homebrew…" />
      )}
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
          isStale={isStale || data.servicesCheckedAt !== undefined}
          tooltip={data.servicesCheckedAt !== undefined ? lastCheckedTooltip(data.servicesCheckedAt) : tooltip(data)}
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
