import { Color, Icon, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { ERROR_IN_VIEW } from "../lib/actions";
import { BAND_COLOR } from "../lib/colors";
import { quotaEmptyState } from "../lib/gauges";
import { loadHistory } from "../lib/history";
import { lancettaShowsRemaining } from "../lib/lancetta";
import { loadSnapshot, nowSeconds } from "../lib/snapshot";
import { quotaTrends, TrendAccessory, trendEmptyState } from "../lib/trend";
import { QuotaActions } from "../lib/widget-actions";

/** A visible card reads the history again every five minutes: a window's line moves slowly. */
const REREAD_MS = 5 * 60 * 1000;

/** The accessory icons: an old reading, the pace running out (coloured by its tone), a history that could not be read. */
const ICON = {
  clock: Icon.Clock,
  runOut: Icon.Warning,
  noHistory: { source: Icon.ExclamationMark, tintColor: Color.SecondaryText },
} as const;

/**
 * Each agent's windows as lines from their opening to now, from `Lancetta history --json`, with
 * the value now and Lancetta's own forecast of when the pace runs out. Hidden, the manifest's
 * `interval` keeps the card current.
 */
export default function QuotaTrend() {
  // a failed read is the card's empty state, never a toast: a widget cannot raise one on its own
  const snapshot = usePromise(loadSnapshot, [], ERROR_IN_VIEW);
  // the history only draws the lines: when it fails, the charts keep their numbers and say so
  const history = usePromise(loadHistory, [], ERROR_IN_VIEW);
  // read again with the snapshot, so a card left open follows Lancetta's Show Remaining
  const { data: showLeft, isLoading: settingLoading, revalidate: rereadSetting } = usePromise(lancettaShowsRemaining);
  const { revalidate: rereadSnapshot } = snapshot;
  const { revalidate: rereadHistory } = history;

  useEffect(() => {
    const timer = setInterval(() => {
      rereadSnapshot();
      rereadHistory();
      rereadSetting();
    }, REREAD_MS);
    return () => clearInterval(timer);
  }, [rereadSnapshot, rereadHistory, rereadSetting]);

  const trends =
    snapshot.data && (history.data || history.error)
      ? quotaTrends(snapshot.data, history.data ?? null, nowSeconds(), showLeft === true)
      : [];
  const empty = snapshot.data ? trendEmptyState(snapshot.data) : quotaEmptyState(snapshot.error);

  return (
    <Widget.Charts
      isLoading={snapshot.isLoading || history.isLoading || (settingLoading && showLeft === undefined)}
      // the empty state's fix only while it shows: with charts on the card, Enter opens Lancetta
      actions={<QuotaActions fix={trends.length ? null : empty.fix} />}
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {trends.map(({ id, tone, accessories, ...trend }) => (
        <Widget.Charts.Item
          key={id}
          {...trend}
          // percentages: a window going from 1% to 2% stays a low line, not a full-height one
          min={0}
          max={100}
          color={tone && BAND_COLOR[tone]}
          accessories={accessories.map(toAccessory)}
        />
      ))}
    </Widget.Charts>
  );
}

function toAccessory({ text, tone, icon, tooltip }: TrendAccessory): Widget.Accessory {
  return {
    text: text !== undefined && tone ? { value: text, color: BAND_COLOR[tone] } : text,
    icon: icon === "runOut" && tone ? { source: Icon.Warning, tintColor: BAND_COLOR[tone] } : icon && ICON[icon],
    tooltip,
  };
}
