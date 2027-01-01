import { Color, Widget, getPreferenceValues } from '@raycast/api';
import { compactNumber, shortDate } from '../utils/format';
import { GaugeColor, minutesGauge } from '../utils/widgets';
import {
  CardActions,
  OpenBuildStatus,
  STALE_TOOLTIP,
  TEAM_NOT_FOUND,
  cardMessage,
} from './card-actions';
import { loadBuildStatus } from './load';
import { useCard } from './use-card';

const GAUGE_COLOR: Record<GaugeColor, Color> = {
  green: Color.Green,
  orange: Color.Orange,
  red: Color.Red,
};

export default function BuildMinutes() {
  const { team = '' } = getPreferenceValues<Preferences.Widgets.BuildMinutes>();
  const {
    data: loaded,
    error,
    stale,
    isLoading,
    revalidate,
  } = useCard(loadBuildStatus, [team]);
  const status = loaded?.status;
  const gauge = status ? minutesGauge(status) : null;
  // Credit-based plans have no minute allowance: show the real minutes used, with no ring.
  const usedOnly =
    !gauge && typeof status?.minutes.current === 'number'
      ? status.minutes.current
      : null;
  const resets = status?.minutes.period_end_date
    ? `resets ${shortDate(status.minutes.period_end_date)}`
    : undefined;

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <CardActions
          error={error}
          onReload={revalidate}
          open={<OpenBuildStatus teamSlug={loaded?.team.slug ?? team} />}
        />
      }
    >
      {/* The reading stays within a gauge's five characters; the counts and dates are in the hover text. */}
      {gauge && status && (
        <Widget.Gauges.Item
          title="Build Minutes"
          value={gauge.reading}
          subtitle={[`${gauge.used} of ${gauge.included} min`, resets]
            .filter(Boolean)
            .join(' · ')}
          fraction={gauge.fraction}
          color={GAUGE_COLOR[gauge.color]}
          isStale={stale}
          tooltip={stale ? STALE_TOOLTIP : loaded?.team.name}
        />
      )}
      {usedOnly !== null && (
        <Widget.Gauges.Item
          title="Build Minutes"
          value={compactNumber(usedOnly)}
          subtitle={[
            loaded?.team.plan_credits != null
              ? `${usedOnly} min, credit-based plan`
              : `${usedOnly} min, no minute allowance`,
            resets,
          ]
            .filter(Boolean)
            .join(' · ')}
          isStale={stale}
          tooltip={stale ? STALE_TOOLTIP : loaded?.team.name}
        />
      )}
      <Widget.EmptyState
        {...cardMessage(
          error,
          'Minutes',
          !loaded
            ? TEAM_NOT_FOUND
            : {
                title: 'No Build Minutes',
                subtitle: 'None reported for this team.',
              },
        )}
      />
    </Widget.Gauges>
  );
}
