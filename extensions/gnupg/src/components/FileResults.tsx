import { Action, ActionPanel, Icon, List, popToRoot } from "@raycast/api";
import { basename, dirname } from "node:path";

export type FileResult = {
  path: string;
  source: string;
  ok: boolean;
  message?: string;
};

type Props = {
  results: FileResult[];
};

export function FileResults({ results }: Props) {
  return (
    <List searchBarPlaceholder="Filter files">
      {results.map((result) => (
        <List.Item
          key={`${result.source}-${result.path}`}
          title={result.ok ? basename(result.path) : basename(result.source)}
          subtitle={result.ok ? dirname(result.path) : result.message}
          icon={result.ok ? Icon.CheckCircle : Icon.XMarkCircle}
          accessories={[{ text: result.ok ? "Done" : "Failed" }]}
          actions={
            <ActionPanel>
              {result.ok ? <Action.ShowInFinder path={result.path} /> : null}
              <Action.CopyToClipboard title="Copy Path" content={result.path} icon={Icon.Clipboard} />
              <Action title="Done" icon={Icon.CheckCircle} onAction={popToRoot} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
