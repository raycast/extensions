import { Color, environment, Icon, Keyboard, launchCommand, LaunchType, MenuBarExtra, open } from "@raycast/api"
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils"
import { findSelectedSite, getSiteIcon, SiteLaunchContext, SiteOverview } from "./components/site-picker"
import { formatChange, formatCount } from "./lib/format"
import { api, APP_URL, cache, hasUsableConnection, LIVE_SITES_KEY } from "./lib/highseat"

async function fetchOverviews(siteId: string | undefined) {
  const { data: sites } = await api.get("/stats/sites")
  cache.set(LIVE_SITES_KEY, JSON.stringify(sites))
  return { connected: true as const, sites, site: findSelectedSite(sites, siteId) }
}

/**
 * A menu bar command also runs in the background, so it never starts a sign-in on its own. Without
 * a connection, or with one whose refresh was refused, it offers one, and the person opens the
 * browser by choosing it.
 */
async function fetchLive(siteId: string | undefined, showAllSites: boolean) {
  if (!(await hasUsableConnection())) return { connected: false as const }

  // Opening the menu reads every site in one call, as does the total. A background refresh of one
  // site reads only that site.
  const cached = cache.get(LIVE_SITES_KEY)
  if (showAllSites || environment.launchType !== LaunchType.Background || !cached) return fetchOverviews(siteId)

  const sites: SiteOverview[] = JSON.parse(cached)
  const site = findSelectedSite(sites, siteId)
  if (!site) return fetchOverviews(siteId)

  try {
    const realtime = await api.get("/sites/{site}/stats/realtime", { path: { site: site.id } })
    return { connected: true as const, sites, site: { ...site, online: realtime.data.visitors } }
  } catch {
    // The cached site may be gone from the connection, so the list is read again.
    return fetchOverviews(siteId)
  }
}

/** Every site's figures added up. A person who visits two sites counts once on each. */
function getTotal(sites: SiteOverview[]) {
  return {
    online: sites.reduce((sum, site) => sum + site.online, 0),
    visitors: sites.reduce((sum, site) => sum + site.visitors, 0),
    previousVisitors: sites.reduce((sum, site) => sum + site.previousVisitors, 0),
  }
}

/** A row's figures: visitors now, over 24 hours, and the change against the 24 hours before. */
function formatFigures({
  online,
  visitors,
  previousVisitors,
}: Pick<SiteOverview, "online" | "visitors" | "previousVisitors">) {
  const change = formatChange(visitors, previousVisitors)
  return [`${formatCount(online)} now`, `${formatCount(visitors)} in 24 hours`, change].filter(Boolean).join(" · ")
}

async function openCommand(name: "view-sites" | "view-stats", context?: SiteLaunchContext) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context })
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${name === "view-sites" ? "View Sites" : "View Stats"}` })
  }
}

export default function LiveVisitors() {
  const [siteId, setSiteId] = useCachedState<string | undefined>("site-id", undefined)
  // Kept apart from `site-id`, which the commands and widgets read, since they have no all-sites view.
  const [showAllSites, setShowAllSites] = useCachedState("menu-bar-all-sites", false)
  const { data, isLoading } = useCachedPromise(fetchLive, [siteId, showAllSites])

  if (data && !data.connected) {
    return (
      <MenuBarExtra
        icon={{ source: "menu-bar.svg", tintColor: Color.PrimaryText }}
        isLoading={isLoading}
        tooltip="Highseat"
      >
        <MenuBarExtra.Item title="Connect Highseat" onAction={() => openCommand("view-sites")} />
      </MenuBarExtra>
    )
  }

  const sites = data?.sites ?? []
  const site = data?.site
  const total = getTotal(sites)
  const hasTotal = sites.length > 1
  const showsTotal = showAllSites && hasTotal
  const online = showsTotal ? total.online : site?.online

  return (
    <MenuBarExtra
      icon={{ source: "icon.png" }}
      title={online === undefined ? undefined : formatCount(online)}
      tooltip={
        showsTotal ? "Visitors on all your sites right now" : site ? `Visitors on ${site.name} right now` : "Highseat"
      }
      isLoading={isLoading}
    >
      {showsTotal ? (
        <MenuBarExtra.Section title="All Sites">
          <MenuBarExtra.Item title="View Sites" icon={Icon.List} onAction={() => openCommand("view-sites")} />
          <MenuBarExtra.Item
            title="Open Dashboard"
            icon={Icon.Globe}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={() => open(APP_URL)}
          />
        </MenuBarExtra.Section>
      ) : (
        site && (
          <MenuBarExtra.Section title={site.name}>
            <MenuBarExtra.Item
              title="View Stats"
              icon={Icon.LineChart}
              onAction={() => openCommand("view-stats", { siteId: site.id })}
            />
            <MenuBarExtra.Item
              title="Open Dashboard"
              icon={Icon.Globe}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => open(`${APP_URL}/${site.domain}/realtime`)}
            />
          </MenuBarExtra.Section>
        )
      )}
      <MenuBarExtra.Section title="Show in Menu Bar">
        {hasTotal && (
          <MenuBarExtra.Item
            icon={showsTotal ? Icon.Checkmark : Icon.Layers}
            title="All Sites"
            subtitle={formatFigures(total)}
            tooltip="Every site added up"
            onAction={() => setShowAllSites(true)}
          />
        )}
        {sites.map(row => (
          <MenuBarExtra.Item
            key={row.id}
            // A menu item has no checked state, so the shown row trades its favicon for a check.
            icon={!showsTotal && row.id === site?.id ? Icon.Checkmark : getSiteIcon(row)}
            title={row.name}
            subtitle={formatFigures(row)}
            onAction={() => {
              setShowAllSites(false)
              setSiteId(row.id)
            }}
          />
        ))}
      </MenuBarExtra.Section>
    </MenuBarExtra>
  )
}
