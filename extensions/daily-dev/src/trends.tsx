import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API_BASE, authHeaders, parseResponse, Trends } from "./lib/api";

export default function Command() {
  const { data, isLoading } = useFetch(`${API_BASE}/trends/`, {
    headers: authHeaders(),
    parseResponse: parseResponse<{ data: Trends }>,
  });
  const markdown = data?.data.markdown ?? "";

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Daily.dev" icon={Icon.Globe} url="https://app.daily.dev" />
          {markdown && <Action.CopyToClipboard title="Copy Markdown" content={markdown} />}
        </ActionPanel>
      }
    />
  );
}
