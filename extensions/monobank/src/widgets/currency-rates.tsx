import { Action, ActionPanel, Color, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import WidgetActions, { OpenCommandAction } from "../components/widgets/WidgetActions";
import { DEFAULT_WIDGET_RATE_IDS, STORAGE_KEYS } from "../data/constants";
import { shortcuts } from "../data/shortcuts";
import { findPreviousSnapshot, getRatePoints, getRateSnapshots, toLocalDay } from "../services/rateHistory";
import { loadRates } from "../services/rates";
import { readJson } from "../services/storage";
import { WIDGET_MAX_ITEMS, getEmptyState, logLoadError, takeWidgetMaxAge } from "../services/widgets";
import { CurrencyRate } from "../types";
import {
  formatRateChange,
  formatRateChangeTooltip,
  formatRate,
  formatUpdatedAt,
  getChangeField,
  getRateChange,
  getRateSubtitle,
  getRateTitle,
  getShortRateTitle,
} from "../utils";

/**
 * The rates pinned in "Show Currency Rates", in their pinned order, or `DEFAULT_WIDGET_RATE_IDS` when none of them
 * is. Each comes with its change since the previous day and the points of its chart: its sell rate (or its cross
 * rate, when it has no other) on each day of the rate history, ending with the current one.
 */
async function loadWidgetRates() {
  const [loaded, pinnedIds] = await Promise.all([
    loadRates(takeWidgetMaxAge().rates),
    readJson<string[]>(STORAGE_KEYS.pinnedRates),
  ]);
  // After `loadRates`, which saves today's snapshot when it fetches.
  const snapshots = await getRateSnapshots();
  // The day of the rates shown, which the cache may have from an earlier day: its snapshot is the current rates.
  const day = toLocalDay(loaded.updatedAt);
  const earlier = snapshots.filter((snapshot) => snapshot.day < day);
  const previous = findPreviousSnapshot(snapshots, day);

  const find = (ids: string[]) =>
    ids
      .map((id) => loaded.rates.find((rate) => rate.id === id))
      .filter((rate): rate is CurrencyRate => !!rate)
      .slice(0, WIDGET_MAX_ITEMS);
  const pinned = find(pinnedIds ?? []);
  const rates = pinned.length ? pinned : find(DEFAULT_WIDGET_RATE_IDS);

  return {
    rates: rates.map((rate) => {
      const field = getChangeField(rate);
      const current = field === "cross" ? rate.rateCross : rate.rateSell;
      const points = getRatePoints(earlier, rate.id, field);
      if (current !== undefined) points.push({ time: loaded.updatedAt, value: current });
      return { rate, change: getRateChange(rate, previous, field), points };
    }),
    previousDay: previous?.day,
    updatedAt: loaded.updatedAt,
  };
}

export default function CurrencyRates() {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadWidgetRates, [], { onError: logLoadError });

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <WidgetActions revalidate={revalidate}>
          <OpenCommandAction title="Open Currency Rates" command="rates" />
        </WidgetActions>
      }
    >
      <Widget.EmptyState
        {...getEmptyState({
          hasFailed: !!error && !data,
          failedTitle: "Couldn't Load Rates",
          empty: { title: "No Rates" },
        })}
      />
      {data?.rates.map(({ rate, change, points }) => {
        // Raycast doesn't color a chart by its values: green when the rate went up, red when it went down.
        const color = change ? (change.delta > 0 ? Color.Green : Color.Red) : undefined;
        const accessories: Widget.Accessory[] = [
          {
            text: getRateSubtitle(rate),
            tooltip: `${getRateTitle(rate)} · Updated ${formatUpdatedAt(data.updatedAt)}`,
          },
        ];
        if (change && data.previousDay) {
          accessories.push({
            text: { value: formatRateChange(change.delta), color },
            tooltip: formatRateChangeTooltip(change, data.previousDay),
          });
        }

        return (
          <Widget.Charts.Item
            key={rate.id}
            id={rate.id}
            // Short, since a narrow card cuts the title first to fit the rates beside it.
            title={getShortRateTitle(rate)}
            accessories={accessories}
            color={color}
            points={points}
            actions={
              <ActionPanel>
                {rate.rateCross !== undefined ? (
                  <Action.CopyToClipboard
                    title="Copy Cross Rate"
                    content={formatRate(rate.rateCross)}
                    shortcut={shortcuts.copyRate}
                  />
                ) : (
                  <>
                    {rate.rateSell !== undefined && (
                      <Action.CopyToClipboard
                        title="Copy Sell Rate"
                        content={formatRate(rate.rateSell)}
                        shortcut={shortcuts.copyRate}
                      />
                    )}
                    {rate.rateBuy !== undefined && (
                      <Action.CopyToClipboard title="Copy Buy Rate" content={formatRate(rate.rateBuy)} />
                    )}
                  </>
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Charts>
  );
}
