import { Widget } from "@raycast/api"
import {
  AllSitesItemActions,
  MAX_WIDGET_ITEMS,
  SiteItemActions,
  useWidgetData,
  WidgetActions,
  WidgetEmptyState,
} from "../components/widget-state"
import { formatCount } from "../lib/format"
import { api } from "../lib/highseat"

/** A live count goes stale fast, so a card on screen reads it again each minute. */
const REFRESH_SECONDS = 60

async function fetchOverviews() {
  const { data } = await api.get("/sites/overview")
  return data
}

export default function LiveVisitorsWidget() {
  const {
    value: sites = [],
    connected,
    isLoading,
    error,
    revalidate,
  } = useWidgetData("widget-live-visitors", fetchOverviews, [], REFRESH_SECONDS)
  const hasTotal = sites.length > 1
  const online = sites.reduce((sum, site) => sum + site.online, 0)

  return (
    <Widget.Stats isLoading={isLoading} actions={<WidgetActions connected={connected} onRefresh={revalidate} />}>
      <WidgetEmptyState
        connected={connected}
        error={error}
        isLoading={isLoading}
        empty={{ title: "No sites yet", subtitle: "Add a site in the dashboard." }}
      />
      {connected && hasTotal && (
        <Widget.Stats.Item
          id="all-sites"
          title="All Sites"
          value={formatCount(online)}
          tooltip={`${formatCount(online)} on all ${formatCount(sites.length)} sites now, every site added up`}
          actions={<AllSitesItemActions />}
        />
      )}
      {/* The first sites in the person's dashboard order, as Traffic shows them. */}
      {connected &&
        sites
          .slice(0, hasTotal ? MAX_WIDGET_ITEMS - 1 : MAX_WIDGET_ITEMS)
          .map(site => (
            <Widget.Stats.Item
              key={site.id}
              id={site.id}
              title={site.name}
              value={formatCount(site.online)}
              tooltip={`${formatCount(site.online)} on ${site.name} now, ${formatCount(site.visitors)} in the last 24 hours`}
              actions={<SiteItemActions site={site} command="view-stats" page="/realtime" />}
            />
          ))}
    </Widget.Stats>
  )
}
