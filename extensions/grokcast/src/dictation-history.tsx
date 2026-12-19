import { Action, ActionPanel, Alert, confirmAlert, Icon, List } from "@raycast/api"
import { showFailureToast } from "@raycast/utils"
import { useGrokPromise } from "./lib/use-grok-promise.ts"
import * as Effect from "effect/Effect"
import { detailRows } from "./lib/dictation.ts"
import { GrokRuntime } from "./lib/grok.ts"
import { DictationHistory, type HistoryEntry } from "./lib/history.ts"

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })

export default function DictationHistoryCommand() {
  const {
    data: list = [],
    error,
    isLoading,
    revalidate,
  } = useGrokPromise(() => DictationHistory.use((history) => history.list), [])

  const change = (program: Effect.Effect<void, unknown, DictationHistory>, failure: string) =>
    GrokRuntime.runFork(
      program.pipe(
        Effect.andThen(
          Effect.sync(() => {
            void revalidate()
          }),
        ),
        Effect.catch((error) => Effect.tryPromise(() => showFailureToast(error, { title: failure }))),
        Effect.ignore,
      ),
    )

  const remove = async (entry: HistoryEntry) => {
    const confirmed = await confirmAlert({
      title: "Delete this dictation?",
      message: "This removes it from this Mac.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    })

    if (confirmed) {
      change(
        DictationHistory.use((history) => history.remove(entry.id)),
        "Could not delete the dictation",
      )
    }
  }

  const clearAll = async () => {
    const confirmed = await confirmAlert({
      title: "Delete all dictations?",
      message: "This removes the dictation history from this Mac.",
      primaryAction: { title: "Delete All", style: Alert.ActionStyle.Destructive },
    })

    if (confirmed) {
      change(
        DictationHistory.use((history) => history.clear),
        "Could not delete the dictations",
      )
    }
  }

  return (
    <List isLoading={isLoading} isShowingDetail={list.length > 0} searchBarPlaceholder="Search dictations">
      <List.EmptyView
        icon={Icon.Microphone}
        title={error ? "Could not load dictations" : "No dictations yet"}
        description="Run Dictate to add one. Turn off Keep History in the extension preferences to stop saving them."
      />
      {list.map((entry) => (
        <List.Item
          key={entry.id}
          title={entry.text}
          detail={
            <List.Item.Detail
              markdown={entry.text}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Dictated" text={dateFormat.format(entry.createdAt)} />
                  {detailRows(entry).map((row) => (
                    <List.Item.Detail.Metadata.Label key={row.title} title={row.title} text={row.text} />
                  ))}
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action.Paste content={entry.text} />
              <Action.CopyToClipboard content={entry.text} />
              <Action
                title="Delete Dictation"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => void remove(entry)}
              />
              <Action
                title="Delete All Dictations"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                onAction={clearAll}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  )
}
