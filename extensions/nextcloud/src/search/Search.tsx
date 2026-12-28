import path from "path";
import { useState } from "react";
import { Action, ActionPanel, List } from "@raycast/api";
import filesize from "file-size";
import { SearchResult, useSearch } from "./hooks";
import { getIcon } from "./utils";
import { BASE_URL } from "../config";

const PAGE_SIZE = 100;

export function Search() {
  const { results, isLoading, isLive, search } = useSearch();
  const [visible, setVisible] = useState(PAGE_SIZE);

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={(text) => {
        setVisible(PAGE_SIZE);
        search(text);
      }}
      searchBarPlaceholder="Search files..."
      throttle={isLive}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: results.length > visible,
        onLoadMore: () => setVisible((count) => count + PAGE_SIZE),
      }}
    >
      <List.Section title="Results" subtitle={String(results.length)}>
        {results.slice(0, visible).map((result) => (
          <Item key={result.fileId} result={result} />
        ))}
      </List.Section>
    </List>
  );
}

function Item({ result }: { result: SearchResult }) {
  const dirname = path.dirname(result.fullpath);
  const filename = path.basename(result.fullpath);
  const url = result.contentType
    ? `${BASE_URL}/index.php/apps/files/files/${result.fileId}?dir=${encodeURIComponent(dirname)}&editing=false&openfile=true`
    : `${BASE_URL}/apps/files/?dir=${encodeURIComponent(result.fullpath)}&view=files`;
  const approxFileSize = filesize(result.size).human("si");

  return (
    <List.Item
      title={filename}
      subtitle={dirname}
      accessoryTitle={approxFileSize}
      icon={getIcon(result.contentType)}
      actions={
        <ActionPanel title={filename}>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open in Browser" url={url} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
