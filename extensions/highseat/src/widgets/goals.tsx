import { Color, Widget } from "@raycast/api"
import { useCachedState } from "@raycast/utils"
import { findSelectedSite } from "../components/site-picker"
import {
  MAX_WIDGET_ITEMS,
  SiteItemActions,
  useWidgetData,
  WidgetActions,
  WidgetEmptyState,
} from "../components/widget-state"
import { formatCount, formatPercent } from "../lib/format"
import { api } from "../lib/highseat"

const PERIOD = "7d"

/** Each goal gets its own ring color, in order, so neighbouring rings stay apart. */
const RING_COLORS = [Color.Blue, Color.Green, Color.Orange, Color.Purple, Color.Magenta, Color.Yellow]

async function fetchGoals(siteId: string | undefined) {
  const { data: sites } = await api.get("/sites")
  const site = findSelectedSite(sites, siteId)
  if (!site) return

  const { data: goals } = await api.get("/sites/{site}/goals/conversions", {
    path: { site: site.id },
    query: { period: PERIOD },
  })
  // The API answers the most reached goals first, so the cap keeps those.
  return { site, goals: goals.slice(0, MAX_WIDGET_ITEMS) }
}

export default function GoalsWidget() {
  // View Sites, View Stats and View Goals write this key, so the card follows the site picked there.
  const [siteId] = useCachedState<string | undefined>("site-id", undefined)
  const { value, connected, isLoading, error, revalidate } = useWidgetData("widget-goals", fetchGoals, [siteId])
  const site = value?.site

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={<WidgetActions connected={connected} site={site} command="view-goals" onRefresh={revalidate} />}
    >
      <WidgetEmptyState
        connected={connected}
        error={error}
        isLoading={isLoading}
        empty={
          site
            ? { title: "No goals yet", subtitle: `Add one to ${site.name} in the dashboard.` }
            : { title: "No sites yet", subtitle: "Add a site in the dashboard." }
        }
      />
      {connected &&
        site &&
        value.goals.map((goal, index) => (
          <Widget.Gauges.Item
            key={goal.id}
            id={goal.id}
            title={goal.name}
            value={formatPercent(goal.rate)}
            fraction={goal.rate / 100}
            color={RING_COLORS[index % RING_COLORS.length]}
            // A ring with an icon moves its title into the tooltip, so these rings take none.
            tooltip={`${formatCount(goal.visitors)} visitors on ${site.name}, last 7 days`}
            actions={<SiteItemActions site={site} command="view-goals" />}
          />
        ))}
    </Widget.Gauges>
  )
}
