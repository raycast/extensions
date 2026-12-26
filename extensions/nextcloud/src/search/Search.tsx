import { Action, ActionPanel, List } from "@raycast/api";
import filesize from "file-size";
import { SearchResult, useSearch } from "./hooks";
import { getIcon } from "./utils";
import { BASE_URL } from "../config";

const MAX_VISIBLE = 100;

export function Search() {
  const { results, isLoading, isLive, search } = useSearch();
  const count = results.length > MAX_VISIBLE ? `${MAX_VISIBLE} of ${results.length}` : String(results.length);

  return (
    <List isLoading={isLoading} onSearchTextChange={search} searchBarPlaceholder="Search files..." throttle={isLive}>
      <List.Section title="Results" subtitle={count}>
        {results.slice(0, MAX_VISIBLE).map((result) => (
          <Item key={result.fileId} result={result} />
        ))}
      </List.Section>
    </List>
  );
}

function Item({ result }: { result: SearchResult }) {
  const url = result.contentType
    ? `${BASE_URL}/index.php/apps/files/files/${result.fileId}?dir=${encodeURIComponent(result.dirname)}&editing=false&openfile=true`
    : `${BASE_URL}/apps/files/?dir=${encodeURIComponent(result.fullpath)}&view=files`;
  const approxFileSize = filesize(result.size).human("si");

  return (
    <List.Item
      title={result.filename}
      subtitle={result.dirname}
      accessoryTitle={approxFileSize}
      icon={getIcon(result.contentType)}
      actions={
        <ActionPanel title={result.filename}>
          <ActionPanel.Section>
            <Action.OpenInBrowser title="Open in Browser" url={url} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
