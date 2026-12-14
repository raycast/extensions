import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { preferences } from "../utils/preferences";
import { brewFetchOutdated } from "../utils/brew/fetch";
import { brewFetchServices } from "../utils/brew/services";
import { pinnedTooltip, summarizeBrew, type BrewWidgetSummary } from "../utils/brew/widget-summary";

// `brew outdated` runs `brew update` first once Homebrew's auto-update interval
// has passed, which can take minutes and changes the taps. The card only reads
// what Homebrew already knows; Show Upgrades is where Homebrew updates.
const NO_AUTO_UPDATE = { HOMEBREW_NO_AUTO_UPDATE: "1" };
// A widget run stops after 30 seconds; both reads take a few seconds.
const READ_TIMEOUT_MS = 20_000;

async function readSummary(): Promise<BrewWidgetSummary> {
  const signal = AbortSignal.timeout(READ_TIMEOUT_MS);
  const [outdated, services] = await Promise.all([
    brewFetchOutdated(preferences.greedyUpgrades, signal, true, NO_AUTO_UPDATE),
    // The upgrade counts still help when only the services list fails.
    brewFetchServices(signal).catch(() => undefined),
  ]);
  return summarizeBrew(outdated, services, Date.now());
}

function openCommand(name: "outdated" | "manage-services") {
  return launchCommand({ name, type: LaunchType.UserInitiated });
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

  const showUpgrades = (
    <Action title="Show Upgrades" icon={Icon.ArrowUpCircle} onAction={() => openCommand("outdated")} />
  );
  const manageServices = (
    <Action title="Manage Services" icon={Icon.Gear} onAction={() => openCommand("manage-services")} />
  );
  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;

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
      {data && (
        <Widget.Stats.Item
          id="formulae"
          title="Outdated Formulae"
          value={String(data.formulae)}
          isStale={isStale}
          tooltip={
            isStale ? lastCheckedTooltip(data, pinnedTooltip(data.pinnedFormulae)) : pinnedTooltip(data.pinnedFormulae)
          }
          actions={outdatedActions}
        />
      )}
      {data && (
        <Widget.Stats.Item
          id="casks"
          title="Outdated Casks"
          value={String(data.casks)}
          isStale={isStale}
          tooltip={
            isStale ? lastCheckedTooltip(data, pinnedTooltip(data.pinnedCasks)) : pinnedTooltip(data.pinnedCasks)
          }
          actions={outdatedActions}
        />
      )}
      {data?.services && (
        <Widget.Stats.Item
          id="services"
          title="Services Running"
          value={`${data.services.running} of ${data.services.total}`}
          isStale={isStale}
          tooltip={isStale ? lastCheckedTooltip(data) : undefined}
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
