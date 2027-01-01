import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api"
import { showFailureToast, useCachedPromise } from "@raycast/utils"
import { useEffect } from "react"
import { APP_URL, hasUsableConnection, highseat } from "../lib/highseat"
import type { Site, SiteLaunchContext } from "./site-picker"

type Fetcher<Args extends unknown[], Data> = (...args: Args) => Promise<Data>

/** A card keeps its first twelve items and leaves the rest out, so a widget picks them itself. */
export const MAX_WIDGET_ITEMS = 12

/**
 * A widget's data, read only while the connection works without a sign-in. A widget refreshes in
 * the background, where a sign-in would open the browser unasked, so without a connection, or with
 * one whose refresh was refused, it answers `connected: false` and the card offers
 * {@link ConnectAction} instead.
 */
export function useWidgetData<Args extends unknown[], Data>(
  key: string,
  fetcher: Fetcher<Args, Data>,
  args: Args,
  refreshSeconds?: number,
) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (_key: string, ...rest: Args) => {
      if (!(await hasUsableConnection())) return { connected: false as const }
      return { connected: true as const, value: await fetcher(...rest) }
    },
    [key, ...args],
    { keepPreviousData: true },
  )

  // Raycast keeps a visible widget running, so a live figure is read again while it stays on screen.
  useEffect(() => {
    if (!refreshSeconds) return
    const timer = setInterval(revalidate, refreshSeconds * 1000)
    return () => clearInterval(timer)
  }, [refreshSeconds, revalidate])

  return {
    isLoading,
    error,
    revalidate,
    connected: data?.connected,
    value: data?.connected ? data.value : undefined,
  }
}

interface ConnectActionProps {
  onConnect: () => void
}

/** Opens Highseat's consent page. A widget may start a sign-in only from an action the person picks. */
export function ConnectAction({ onConnect }: ConnectActionProps) {
  return (
    <Action
      title="Connect Highseat"
      icon={Icon.Plug}
      onAction={async () => {
        try {
          await highseat.authorize()
          onConnect()
        } catch (error) {
          await showFailureToast(error, { title: "Could not connect Highseat" })
        }
      }}
    />
  )
}

type SiteCommand = "view-stats" | "view-goals"

const COMMAND_TITLES: Record<SiteCommand, string> = {
  "view-stats": "View Stats",
  "view-goals": "View Goals",
}

interface SiteActionsProps {
  site: Site
  command: SiteCommand
  /** The dashboard page the browser action opens, under the site's own path. */
  page?: string
}

/** Opens a site in a Highseat command, so a click stays in Raycast, with the dashboard second. */
function SiteActions({ site, command, page = "" }: SiteActionsProps) {
  const context: SiteLaunchContext = { siteId: site.id }

  return (
    <>
      <Action
        title={COMMAND_TITLES[command]}
        icon={Icon.LineChart}
        onAction={async () => {
          try {
            await launchCommand({ name: command, type: LaunchType.UserInitiated, context })
          } catch (error) {
            await showFailureToast(error, { title: `Could not open ${COMMAND_TITLES[command]}` })
          }
        }}
      />
      <Action.OpenInBrowser title="Open Dashboard" url={`${APP_URL}/${site.domain}${page}`} />
    </>
  )
}

/** The actions of one site's item on a card. */
export function SiteItemActions(props: SiteActionsProps) {
  return (
    <ActionPanel>
      <SiteActions {...props} />
    </ActionPanel>
  )
}

/** The actions of a card's All Sites item: every site in View Sites, with the dashboard second. */
export function AllSitesItemActions() {
  return (
    <ActionPanel>
      <Action
        title="View Sites"
        icon={Icon.List}
        onAction={async () => {
          try {
            await launchCommand({ name: "view-sites", type: LaunchType.UserInitiated })
          } catch (error) {
            await showFailureToast(error, { title: "Could not open View Sites" })
          }
        }}
      />
      <Action.OpenInBrowser title="Open Dashboard" url={APP_URL} />
    </ActionPanel>
  )
}

interface WidgetActionsProps {
  connected: boolean | undefined
  /** The site the card shows, when it shows one: its first action opens the site in `command`. */
  site?: Site
  command?: SiteCommand
  onRefresh: () => void
}

/** The card's own actions: connect when signed out, otherwise open the site or the dashboard, and refresh. */
export function WidgetActions({ connected, site, command = "view-stats", onRefresh }: WidgetActionsProps) {
  if (connected === false) {
    return (
      <ActionPanel>
        <ConnectAction onConnect={onRefresh} />
      </ActionPanel>
    )
  }

  return (
    <ActionPanel>
      {site ? (
        <SiteActions site={site} command={command} />
      ) : (
        <Action.OpenInBrowser title="Open Dashboard" url={APP_URL} />
      )}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={onRefresh} />
    </ActionPanel>
  )
}

interface WidgetEmptyStateProps {
  connected: boolean | undefined
  error: Error | undefined
  isLoading: boolean
  /** The card's text when it is connected and loaded but has nothing to show. */
  empty: { title: string; subtitle?: string }
}

/** One empty state for every card: signed out, failed, or connected with nothing to show. */
export function WidgetEmptyState({ connected, error, isLoading, empty }: WidgetEmptyStateProps) {
  if (connected === false) {
    return <Widget.EmptyState title="Not connected" subtitle="Connect Highseat to see your sites here." />
  }
  if (error && !isLoading) return <Widget.EmptyState title="Could not load" subtitle={error.message} />
  return <Widget.EmptyState {...empty} />
}
