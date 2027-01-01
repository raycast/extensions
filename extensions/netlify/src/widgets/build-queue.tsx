import { Widget, getPreferenceValues } from '@raycast/api';
import {
  CardActions,
  OpenBuildStatus,
  STALE_TOOLTIP,
  TEAM_NOT_FOUND,
  cardMessage,
} from './card-actions';
import { loadBuildStatus } from './load';
import { useCard } from './use-card';

export default function BuildQueue() {
  const { team = '' } = getPreferenceValues<Preferences.Widgets.BuildQueue>();
  const {
    data: loaded,
    error,
    stale,
    isLoading,
    revalidate,
  } = useCard(loadBuildStatus, [team]);
  const status = loaded?.status;
  const stats = status
    ? [
        { title: 'Running', value: status.active },
        { title: 'Queued', value: status.enqueued },
        { title: 'Waiting', value: status.pending_concurrency },
      ]
    : [];

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <CardActions
          error={error}
          onReload={revalidate}
          open={<OpenBuildStatus teamSlug={loaded?.team.slug ?? team} />}
        />
      }
    >
      {stats.map(({ title, value }) => (
        <Widget.Stats.Item
          key={title}
          title={title}
          value={String(value)}
          isStale={stale}
          tooltip={stale ? STALE_TOOLTIP : undefined}
        />
      ))}
      <Widget.EmptyState
        {...cardMessage(
          error,
          'Builds',
          !loaded
            ? TEAM_NOT_FOUND
            : {
                title: 'No Build Status',
                subtitle: 'None reported for this team.',
              },
        )}
      />
    </Widget.Stats>
  );
}
