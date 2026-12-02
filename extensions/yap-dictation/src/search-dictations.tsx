import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { GetYapAction, GetYapPanel, historyFiles, readDictations, statusLabel } from "./yap";

/** Dictations are plain text: shown in the Markdown preview exactly as Paste and Copy insert them. */
function literal(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, "\\$&").replace(/\n/g, "  \n");
}

/** How many recent dictations the list holds; Raycast's own search filters them as you type. */
const RECENT = 500;

export default function Command() {
  const installed = historyFiles().length > 0;
  const { data, isLoading, error, revalidate } = usePromise(() => readDictations(RECENT), [], { execute: installed });

  if (!installed) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Microphone}
          title="No Yap dictations on this Mac"
          description="This extension needs Yap, the offline dictation app for Mac. Install it, dictate once, and your words show up here."
          actions={GetYapPanel()}
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={(data?.length ?? 0) > 0}
      searchBarPlaceholder="Search what you dictated"
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not read Yap's history"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Microphone}
          title="Nothing dictated yet"
          description="Hold your Yap key, talk, let go."
        />
      )}
      {data?.map((item) => {
        const when = new Date(item.created_at);
        const note = statusLabel(item.status);
        return (
          <List.Item
            key={item.id}
            title={item.text.replace(/\s+/g, " ").slice(0, 120)}
            keywords={[...new Set(item.text.toLowerCase().split(/\s+/).filter(Boolean))]}
            accessories={[...(note ? [{ tag: note }] : []), { date: when, tooltip: when.toLocaleString() }]}
            detail={
              <List.Item.Detail
                markdown={literal(item.text)}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label title="Dictated" text={when.toLocaleString()} />
                    <List.Item.Detail.Metadata.Label title="Words" text={String(item.word_count ?? "")} />
                    {note ? <List.Item.Detail.Metadata.Label title="Status" text={note} /> : null}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <Action.Paste content={item.text} />
                <Action.CopyToClipboard content={item.text} />
                <Action.CreateSnippet snippet={{ text: item.text }} title="Save as Snippet" />
                <GetYapAction />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
