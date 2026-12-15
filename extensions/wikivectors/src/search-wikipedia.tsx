import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api"
import { usePromise } from "@raycast/utils"
import { useState } from "react"
import { client } from "./client"
import { Passage, citation, errorText, passageMarkdown } from "./format"

export default function Command() {
  const [query, setQuery] = useState("")
  const q = query.trim()
  const { data, isLoading, error } = usePromise(
    async (text: string) => (await client().search(text, { limit: 10 })) as Passage[],
    [q],
    { execute: q.length >= 3, failureToastOptions: { title: "Couldn't search WikiVectors" } }
  )
  const results = q.length >= 3 ? data || [] : []

  return (
    <List
      isLoading={isLoading && q.length >= 3}
      isShowingDetail={results.length > 0}
      throttle
      searchBarPlaceholder="Search Wikipedia by meaning, e.g. why is the sky blue"
      onSearchTextChange={setQuery}
    >
      {error && q.length >= 3 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't search"
          description={errorText(error)}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : q.length < 3 ? (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="Type a question or a few words" />
      ) : (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="No matching paragraphs" />
      )}
      {results.map((p, i) => (
        <List.Item
          key={`${p.permalink}-${i}`}
          icon={Icon.Document}
          title={p.title}
          subtitle={p.section || undefined}
          detail={<List.Item.Detail markdown={passageMarkdown(p)} />}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open in Browser" url={p.url} />
              <Action.CopyToClipboard title="Copy Paragraph with Credit" content={citation(p)} />
              <Action.OpenInBrowser title="Open Exact Revision" icon={Icon.Clock} url={p.permalink} />
              <Action.CopyToClipboard title="Copy Link" content={p.url} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  )
}
