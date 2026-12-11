import { Color, Widget } from "@raycast/api"
import { SiteItemActions, useWidgetData, WidgetActions, WidgetEmptyState } from "../components/widget-state"
import { formatChange, formatCount } from "../lib/format"
import { api } from "../lib/highseat"
import { getChangeColor } from "../lib/overview"

/** A charts card shows at most twelve charts, so later sites are never read. */
const MAX_SITES = 12

async function fetchTraffic() {
  const { data: sites } = await api.get("/sites/overview")

  return Promise.all(
    sites.slice(0, MAX_SITES).map(async site => {
      const { data } = await api.get("/sites/{site}/timeseries", {
        path: { site: site.id },
        query: { period: "24h", granularity: "hour", compare: "off" },
      })
      // The last bucket is the hour now under way, whose low count would read as a drop.
      return { ...site, points: data.rows.slice(0, -1).map(row => row.visitors) }
    }),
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

  return (
    <Widget.Charts isLoading={isLoading} actions={<WidgetActions connected={connected} onRefresh={revalidate} />}>
      <WidgetEmptyState
        connected={connected}
        error={error}
        isLoading={isLoading}
        empty={{ title: "No sites yet", subtitle: "Add a site in the dashboard." }}
      />
      {connected &&
        sites.map(site => {
          const change = formatChange(site.visitors, site.previousVisitors)
          const color = change ? getChangeColor(change) : Color.SecondaryText

          return (
            <Widget.Charts.Item
              key={site.id}
              id={site.id}
              title={site.name}
              points={site.points}
              min={0}
              color={color}
              accessories={[
                { text: formatCount(site.visitors), tooltip: "Visitors in the last 24 hours" },
                ...(change ? [{ text: { value: change, color }, tooltip: "Against the 24 hours before" }] : []),
              ]}
              actions={<SiteItemActions site={site} command="view-stats" />}
            />
          )
        })}
    </Widget.Charts>
  )
}
