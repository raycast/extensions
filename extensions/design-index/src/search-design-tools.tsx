import { Action, ActionPanel, Icon, Keyboard, List, open, showToast, Toast } from "@raycast/api";
import { showFailureToast, useFetch } from "@raycast/utils";
import { useState } from "react";
import { CATEGORIES, pageUrl, searchUrl, shortUrl, toolUrl, websiteUrl, type SearchResponse, type Tool } from "./api";
import { ToolDetail } from "./tool-detail";

async function openWebsite(id: number) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Opening website" });
  try {
    const response = await fetch(toolUrl(id));
    if (!response.ok) throw new Error(`Design Index answered with status ${response.status}`);
    const { tool } = (await response.json()) as { tool: Tool };
    await open(websiteUrl(tool.website_url));
    await toast.hide();
  } catch (error) {
    await showFailureToast(error, { title: "Could not open the website" });
  }
}

export default function Command() {
  const [text, setText] = useState("");
  const [category, setCategory] = useState("");
  const query = text.trim() || CATEGORIES[category]?.search || "";

  const { data, isLoading, error, revalidate } = useFetch<SearchResponse>(searchUrl(query), {
    execute: query !== "",
    keepPreviousData: true,
    failureToastOptions: { title: "Could not search Design Index" },
  });
  // The last error stays set until a search succeeds, so a new search or a retry shows as loading, not as failed.
  const failed = error && !isLoading;
  const results =
    query && data && !failed ? data.results.filter((tool) => !category || tool.category === category) : [];

  const note = data?.notes[0];

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setText}
      searchBarPlaceholder="Search icons, fonts, UI components…"
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Category" onChange={setCategory}>
          <List.Dropdown.Item title="All Categories" value="" />
          <List.Dropdown.Section>
            {Object.entries(CATEGORIES).map(([value, { title, icon }]) => (
              <List.Dropdown.Item key={value} title={title} value={value} icon={icon} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {query && failed ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Search Design Index"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : query ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={isLoading ? "Searching…" : "No Matches"}
          description={isLoading ? undefined : "Try fewer or more general words, or another category."}
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Find Design Resources"
          description="Type what you need in plain words, or pick a category."
        />
      )}
      <List.Section title="Results" subtitle={note && note[0].toUpperCase() + note.slice(1)}>
        {results.map((tool) => {
          // Only for typed searches: when browsing a category, the matched word is one the person never typed.
          const page = text.trim() ? tool.matchedPage : null;
          return (
            <List.Item
              key={tool.id}
              icon={CATEGORIES[tool.category]?.icon ?? Icon.Globe}
              title={tool.tool_name}
              subtitle={page ? { value: `${page.word} → ${shortUrl(page.url)}`, tooltip: page.url } : tool.description}
              accessories={[{ tag: CATEGORIES[tool.category]?.title ?? tool.category }]}
              actions={
                <ActionPanel>
                  {page && <Action.OpenInBrowser title="Open Matching Page" url={page.url} />}
                  <Action.Push
                    title="Show Details"
                    icon={Icon.Sidebar}
                    target={<ToolDetail id={tool.id} name={tool.tool_name} page={page} />}
                  />
                  <Action title="Open Website" icon={Icon.Globe} onAction={() => openWebsite(tool.id)} />
                  <Action.OpenInBrowser
                    title="Open in Design Index"
                    url={pageUrl(tool.id, tool.tool_name)}
                    shortcut={Keyboard.Shortcut.Common.Open}
                  />
                  <Action.CopyToClipboard
                    title={page ? "Copy Matching Page Link" : "Copy Design Index Link"}
                    content={page ? page.url : pageUrl(tool.id, tool.tool_name)}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
