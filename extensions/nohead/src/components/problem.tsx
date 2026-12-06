import { ActionPanel, Icon, List, type Image } from "@raycast/api"
import type { ReactNode } from "react"
import { messageOf } from "../lib/data"
import { SignOutAction } from "./sign-out-action"

interface Notice {
  icon: Image.ImageLike
  title: string
  description: string
  /** What fixes it: signing out, unless given. */
  action?: ReactNode
}

/**
 * Raycast's state view: what's wrong and what fixes it. Grid.EmptyView is
 * the same component, so grids show it too.
 */
function Notice(props: Notice) {
  return (
    <List.EmptyView
      icon={props.icon}
      title={props.title}
      description={props.description}
      actions={<ActionPanel>{props.action ?? <SignOutAction />}</ActionPanel>}
    />
  )
}

/** In place of a screen: what's wrong, and what fixes it. */
export function Problem(props: Notice) {
  return (
    <List>
      <Notice {...props} />
    </List>
  )
}

/** A list's or grid's empty view when loading it fails: why, in the API's words. */
export function Failure(props: { title: string; error: unknown }) {
  return (
    <Notice
      icon={Icon.Warning}
      title={props.title}
      description={messageOf(props.error)}
    />
  )
}
