import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { findTools } from "./api";

export default function FindFileTool() {
  const [typed, setTyped] = useState("");
  const query = typed.trim();
  const { data, isLoading, error, revalidate } = useCachedPromise(findTools, [query], {
    execute: query.length > 1,
    keepPreviousData: true,
  });
  const tools = query.length > 1 ? (data ?? []) : [];
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="What do you need to do? For example, compress PDF to 200 KB"
      filtering={false}
      onSearchTextChange={setTyped}
      throttle
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Find Tools"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Hammer}
          title={query.length > 1 ? "No Matching Tool" : "Describe the Job"}
          description="Compress, convert, crop, or redact PDFs, images, and videos. The tools run in your browser."
        />
      )}
      {tools.map((tool) => (
        <List.Item
          key={tool.url}
          icon={Icon.Document}
          title={tool.name}
          subtitle={tool.what_it_does}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Tool" url={tool.url} />
              <Action.CopyToClipboard title="Copy Link" content={tool.url} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
