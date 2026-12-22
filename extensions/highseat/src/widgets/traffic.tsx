import { Color, Widget } from "@raycast/api"
import type { ReactElement } from "react"
import {
  AllSitesItemActions,
  MAX_WIDGET_ITEMS,
  SiteItemActions,
  useWidgetData,
  WidgetActions,
  WidgetEmptyState,
} from "../components/widget-state"
import { formatChange, formatCount } from "../lib/format"
import { api } from "../lib/highseat"
import { getChangeColor } from "../lib/overview"

interface Trend {
  visitors: number
  previousVisitors: number
  points: number[]
}

async function fetchTraffic() {
  const { data: sites } = await api.get("/stats/sites")

  // Every site is read, not only the ones shown, so the All Sites line covers them all.
  return Promise.all(
    sites.map(async site => {
      const { data } = await api.get("/sites/{site}/stats/timeseries", {
        path: { site: site.id },
        query: { period: "24h", granularity: "hour", compare: "off" },
      })
      // The last bucket is the hour now under way, whose low count would read as a drop.
      return { ...site, points: data.rows.slice(0, -1).map(row => row.visitors) }
    }),
  )
}

/**
 * Every site's figures added up. The hours line up from the end, since each series ends at the hour
 * now under way. A person who visits two sites counts once on each.
 */
function getTotal(sites: Trend[]): Trend {
  const length = Math.max(...sites.map(site => site.points.length))
  const points = Array.from({ length }, (_, index) =>
    sites.reduce((sum, site) => sum + (site.points[site.points.length - length + index] ?? 0), 0),
  )

  return {
    visitors: sites.reduce((sum, site) => sum + site.visitors, 0),
    previousVisitors: sites.reduce((sum, site) => sum + site.previousVisitors, 0),
    points,
  }
}

interface TrafficItemProps {
  id: string
  title: string
  trend: Trend
  tooltip: string
  actions: ReactElement
}

function TrafficItem({ id, title, trend, tooltip, actions }: TrafficItemProps) {
  const change = formatChange(trend.visitors, trend.previousVisitors)
  const color = change ? getChangeColor(change) : Color.SecondaryText

  return (
    <Widget.Charts.Item
      id={id}
      title={title}
      points={trend.points}
      min={0}
      color={color}
      accessories={[
        { text: formatCount(trend.visitors), tooltip },
        ...(change ? [{ text: { value: change, color }, tooltip: "Against the 24 hours before" }] : []),
      ]}
      actions={actions}
    />
  )
}

export default function TrafficWidget() {
  const {
    value: sites = [],
    connected,
    isLoading,
    error,
    revalidate,
  } = useWidgetData("widget-traffic", fetchTraffic, [])
  const hasTotal = sites.length > 1

  return (
    <Widget.Charts isLoading={isLoading} actions={<WidgetActions connected={connected} onRefresh={revalidate} />}>
      <WidgetEmptyState
        connected={connected}
        error={error}
        isLoading={isLoading}
        empty={{ title: "No sites yet", subtitle: "Add a site in the dashboard." }}
      />
      {connected && hasTotal && (
        <TrafficItem
          id="all-sites"
          title="All Sites"
          trend={getTotal(sites)}
          tooltip="Visitors in the last 24 hours, every site added up"
          actions={<AllSitesItemActions />}
        />
      )}
      {connected &&
        sites
          .slice(0, hasTotal ? MAX_WIDGET_ITEMS - 1 : MAX_WIDGET_ITEMS)
          .map(site => (
            <TrafficItem
              key={site.id}
              id={site.id}
              title={site.name}
              trend={site}
              tooltip="Visitors in the last 24 hours"
              actions={<SiteItemActions site={site} command="view-stats" />}
            />
          ))}
    </Widget.Charts>
  )
}
