import { Action, ActionPanel, getPreferenceValues, Icon, Image, Keyboard, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { useInitialSearch } from "./lib/use-initial-search";
import { escapeMarkdown, searchWiki, WikiPage } from "./lib/wiki";
import { commandShortcut } from "./lib/shortcuts";

const MAX_IMAGE_HEIGHT = 140;

export default function SearchWiki(props: LaunchProps) {
  // Off by default: a selection could be anything, such as a password, and the search is sent to the wiki.
  const { searchSelectedText } = getPreferenceValues<Preferences.SearchWiki>();
  const [query, setQuery] = useInitialSearch(props.fallbackText, searchSelectedText);
  const [showingDetail, setShowingDetail] = useState(true);
  const { data, isLoading, error, revalidate } = usePromise(searchWiki, [query]);
  const results = query.trim() ? (data ?? []) : [];

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search the OSRS Wiki..."
      isShowingDetail={showingDetail && results.length > 0}
    >
      {error && !data ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't search the wiki"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : query.trim() === "" ? (
        <List.EmptyView
          icon={Icon.Book}
          title="Search the Old School RuneScape Wiki"
          description="Searches article text, so questions like “how to get to zanaris” work too."
        />
      ) : (
        results.map((page) => (
          <List.Item
            key={page.url}
            title={page.title}
            icon={page.image ? { source: page.image.url, mask: Image.Mask.RoundedRectangle } : Icon.Document}
            detail={<List.Item.Detail markdown={pageMarkdown(page)} />}
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action.OpenInBrowser icon={Icon.Globe} url={page.url} />
                  <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy URL" content={page.url} />
                  <Action.CopyToClipboard
                    icon={Icon.Clipboard}
                    title="Copy as Markdown Link"
                    content={`[${page.title}](${page.url})`}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel.Section>
                <Action
                  title={showingDetail ? "Hide Details" : "Show Details"}
                  icon={Icon.Sidebar}
                  shortcut={commandShortcut("d")}
                  onAction={() => setShowingDetail((showing) => !showing)}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

function pageMarkdown(page: WikiPage): string {
  // Small images are never enlarged, since they'd blur.
  const height = page.image && Math.min(MAX_IMAGE_HEIGHT, page.image.height);
  const separator = page.image?.url.includes("?") ? "&" : "?";
  const image = page.image
    ? `![${escapeMarkdown(page.title)}](${page.image.url}${separator}raycast-height=${height})`
    : "";
  const intro = page.intro.split(/\n+/).map(escapeMarkdown).join("\n\n");
  const showSnippet = page.snippet && !plainText(page.intro).includes(plainText(page.snippet).slice(0, 60));

  return [
    image,
    `# ${escapeMarkdown(page.title)}`,
    showSnippet ? `> …${page.snippet}…` : "",
    intro,
    `[Read on the wiki →](${page.url})`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function plainText(markdown: string): string {
  return markdown.replace(/\\(.)/g, "$1").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}
