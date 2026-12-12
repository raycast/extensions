import { Action, Icon, Widget, getPreferenceValues } from '@raycast/api';
import { Site } from '../utils/interfaces';
import { openSite } from '../utils/launch';
import { loadSite } from '../utils/sites';
import { productionStatus } from '../utils/widgets';
import {
  CardActions,
  OpenSearchSites,
  SITE_NOT_FOUND,
  cardMessage,
} from './card-actions';
import { useCard } from './use-card';

export default function ProductionStatus() {
  const { site: siteName } =
    getPreferenceValues<Preferences.Widgets.ProductionStatus>();
  const {
    data: site,
    error,
    stale,
    isLoading,
    revalidate,
  } = useCard(loadSite, [siteName]);

  // Status cards take no EmptyState, so every state is said in the title and subtitle.
  const status =
    site === undefined && !error
      ? { title: 'Loading…', subtitle: siteName }
      : site
        ? productionStatus(site, { stale })
        : cardMessage(error, 'Status', SITE_NOT_FOUND);

  return (
    <Widget.Status
      isLoading={isLoading}
      title={status.title}
      subtitle={status.subtitle}
      actions={
        <CardActions
          error={error}
          onReload={revalidate}
          open={site ? <SiteActions site={site} /> : <OpenSearchSites />}
        />
      }
    />
  );
}

function SiteActions({ site }: { site: Site }) {
  const siteId = site.id;
  return (
    <>
      <Action.OpenInBrowser
        title="Open Live Site"
        icon={Icon.Globe}
        url={site.ssl_url}
      />
      <Action
        title="Open Deploys"
        icon={Icon.Rocket}
        onAction={() => openSite({ siteId, view: 'deploys' })}
      />
      <Action
        title="Open Environment Variables"
        icon={Icon.Key}
        onAction={() => openSite({ siteId, view: 'env' })}
      />
      {site.published_deploy && (
        <Action
          title="Roll Back"
          icon={Icon.ArrowCounterClockwise}
          style={Action.Style.Destructive}
          onAction={() => openSite({ siteId, action: 'rollback' })}
        />
      )}
    </>
  );
}
