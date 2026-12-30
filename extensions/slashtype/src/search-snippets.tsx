import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  asCodeBlock,
  DESKTOP_DOWNLOAD,
  DESKTOP_DOWNLOAD_TITLE,
  LIBRARY_PAGE,
  PLAN_PAGE,
  slashtype,
  SlashtypeError,
  type Snippet,
} from "./api";
import { Connect } from "./connect";
import CreateSnippet from "./create-snippet";
import ImportRaycastSnippets from "./import-raycast-snippets";

export default function Command() {
  const [showingDetail, setShowingDetail] = useState(true);
  const { data, isLoading, error, revalidate } = usePromise(
    async () => (await slashtype<{ snippets: Snippet[] }>("/api/v1/snippets")).snippets,
    [],
    { onError: () => undefined },
  );

  if (error instanceof SlashtypeError && error.badKey) return <Connect onConnected={revalidate} />;
  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="Your snippets could not be loaded"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const snippets = data ?? [];
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail && snippets.length > 0}
      searchBarPlaceholder="Search by keyword, name or text"
    >
      <List.EmptyView
        icon={Icon.Text}
        title={snippets.length === 0 ? "Your library has no snippets yet" : "No snippets match your search"}
        description={
          snippets.length === 0
            ? "Add one, or bring the snippets you keep in Raycast."
            : "Try another keyword, name or text."
        }
        actions={
          <ActionPanel>
            <Action.Push
              title="Import Raycast Snippets"
              icon={Icon.Download}
              target={<ImportRaycastSnippets onImported={revalidate} />}
            />
            <Action.Push title="Create Snippet" icon={Icon.Plus} target={<CreateSnippet onCreated={revalidate} />} />
            <Action
              title="Reload"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
      {snippets.map((snippet) => (
        <List.Item
          key={snippet.keyword}
          icon={Icon.Text}
          title={snippet.keyword}
          subtitle={showingDetail ? undefined : snippet.name}
          keywords={[snippet.name, ...snippet.text.split(/\s+/).slice(0, 40)].filter(Boolean)}
          accessories={showingDetail ? undefined : [{ text: `${snippet.uses} uses` }]}
          detail={
            <List.Item.Detail
              markdown={`${snippet.name ? `**${snippet.name}**\n\n` : ""}${asCodeBlock(snippet.text)}`}
            />
          }
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action.Paste title="Paste Snippet" content={snippet.text} />
                <Action.CopyToClipboard title="Copy Snippet" content={snippet.text} concealed />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title={showingDetail ? "Hide Text" : "Show Text"}
                  icon={Icon.Sidebar}
                  shortcut={{ macOS: { modifiers: ["cmd"], key: "d" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
                  onAction={() => setShowingDetail((shown) => !shown)}
                />
                <Action.Push
                  title="Create Snippet"
                  icon={Icon.Plus}
                  shortcut={Keyboard.Shortcut.Common.New}
                  target={<CreateSnippet onCreated={revalidate} />}
                />
                <Action.OpenInBrowser
                  title="Edit in Slashtype"
                  url={LIBRARY_PAGE}
                  shortcut={Keyboard.Shortcut.Common.Open}
                />
                <Action.OpenInBrowser title={DESKTOP_DOWNLOAD_TITLE} icon={Icon.Download} url={DESKTOP_DOWNLOAD} />
                <Action.OpenInBrowser title="Sync Across Computers & Teams" icon={Icon.Globe} url={PLAN_PAGE} />
                <Action
                  title="Reload"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
