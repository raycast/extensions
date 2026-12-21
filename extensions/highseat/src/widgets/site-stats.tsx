import { Color, Widget } from "@raycast/api"
import { useCachedState } from "@raycast/utils"
import { findSelectedSite } from "../components/site-picker"
import { useWidgetData, WidgetActions, WidgetEmptyState } from "../components/widget-state"
import { api } from "../lib/highseat"
import { getOverviewFigures } from "../lib/overview"

/** The site the commands last picked, read with today's figures against yesterday's. */
async function fetchSiteStats(siteId: string | undefined) {
  const { data: sites } = await api.get("/sites")
  const site = findSelectedSite(sites, siteId)
  if (!site) return

  const overview = await api.get("/sites/{site}/stats/overview", {
    path: { site: site.id },
    query: { period: "day", compare: "previous" },
  })
  return { site, figures: getOverviewFigures(overview) }
}

export default function SiteStatsWidget() {
  // View Sites, View Stats and View Goals write this key, so the card follows the site picked there.
  const [siteId] = useCachedState<string | undefined>("site-id", undefined)
  const { value, connected, isLoading, error, revalidate } = useWidgetData("widget-site-stats", fetchSiteStats, [
    siteId,
  ])
  const site = value?.site

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={<WidgetActions connected={connected} site={site} command="view-stats" onRefresh={revalidate} />}
    >
      <WidgetEmptyState
        connected={connected}
        error={error}
        isLoading={isLoading}
        empty={{ title: "No sites yet", subtitle: "Add a site in the dashboard." }}
      />
      {connected &&
        site &&
        value.figures.map(figure => (
          <Widget.Stats.Item
            key={figure.title}
            title={figure.title}
            value={figure.value}
            fraction={figure.fraction}
            color={figure.fraction === undefined ? undefined : Color.Orange}
            tooltip={[`${site.name} today`, figure.change && `${figure.change} against yesterday`]
              .filter(Boolean)
              .join(", ")}
          />
        ))}
    </Widget.Stats>
  )
}
