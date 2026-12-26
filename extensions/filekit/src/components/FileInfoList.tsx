import { Action, ActionPanel, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { describeItem } from "../lib/file-info";
import { ChecksumList } from "./ChecksumList";

function Item({ path }: { path: string }) {
  const { data, isLoading, error } = usePromise(describeItem, [path], { onError: () => undefined });
  const rows = error ? [{ label: "Error", value: error.message }] : (data ?? []);
  const text = rows.map((r) => `${r.label}: ${r.value}`).join("\n");
  return (
    <List.Item
      title={basename(path)}
      icon={{ fileIcon: path }}
      detail={
        <List.Item.Detail
          isLoading={isLoading}
          metadata={
            <List.Item.Detail.Metadata>
              {rows.map((r) => (
                <List.Item.Detail.Metadata.Label key={r.label} title={r.label} text={r.value} />
              ))}
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Info" content={text} />
          <Action.CopyToClipboard title="Copy Path" content={path} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action.ShowInFinder path={path} />
          <Action.Push title="Checksums" icon={Icon.Fingerprint} target={<ChecksumList paths={[path]} />} />
        </ActionPanel>
      }
    />
  );
}

export function FileInfoList({ paths }: { paths: string[] }) {
  return (
    <List searchBarPlaceholder="Search selected files…" isShowingDetail>
      {paths.map((p) => (
        <Item key={p} path={p} />
      ))}
    </List>
  );
}
