import { Action, ActionPanel, Icon, Image } from "@raycast/api"
import { getFavicon, useCachedPromise, useCachedState } from "@raycast/utils"
import type { ApiResult } from "highseat/api"
import { useEffect, useState } from "react"
import { api } from "../lib/highseat"

export type Site = ApiResult<"/sites">["data"][number]
export type SiteOverview = ApiResult<"/sites/overview">["data"][number]

/** A site's favicon, its corners rounded, since a square favicon reads as a hard tile beside text. */
export function getSiteIcon(site: Site) {
  return getFavicon(`https://${site.domain}`, { fallback: Icon.Globe, mask: Image.Mask.RoundedRectangle })
}

export function useSites() {
  const { data, isLoading, error, revalidate } = useCachedPromise(() => api.get("/sites"))
  return { sites: data?.data ?? [], isLoading, error, revalidate }
}

/** The site last picked, or the first one when that site is gone or none was picked. */
export function findSelectedSite<T extends Site>(sites: T[], siteId: string | undefined) {
  return sites.find(site => site.id === siteId) ?? sites[0]
}

/** What a widget passes when it opens a command on one site. */
export interface SiteLaunchContext {
  siteId?: string
}

/**
 * The sites of the connection and the one last picked, which every site command shares. A site a
 * widget opened the command on becomes the picked one, as if it was picked in the command.
 */
export function useSelectedSite(launchSiteId?: string) {
  const { sites, ...state } = useSites()
  const [siteId, setSiteId] = useCachedState<string | undefined>("site-id", undefined)
  // Shown from the first render, before the cached pick catches up, until another site is picked.
  const [launchedSiteId, setLaunchedSiteId] = useState(launchSiteId)

  useEffect(() => {
    if (launchSiteId) setSiteId(launchSiteId)
  }, [launchSiteId])

  function selectSite(id: string) {
    setLaunchedSiteId(undefined)
    setSiteId(id)
  }

  return {
    sites,
    site: findSelectedSite(sites, launchedSiteId ?? siteId),
    setSiteId: selectSite,
    ...state,
  }
}

interface SwitchSiteActionProps {
  sites: Site[]
  onSelect: (siteId: string) => void
}

export function SwitchSiteAction({ sites, onSelect }: SwitchSiteActionProps) {
  return (
    <ActionPanel.Submenu title="Switch Site" icon={Icon.Switch} shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}>
      {sites.map(site => (
        <Action key={site.id} icon={getSiteIcon(site)} title={site.name} onAction={() => onSelect(site.id)} />
      ))}
    </ActionPanel.Submenu>
  )
}
