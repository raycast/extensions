import { Action, ActionPanel, Clipboard, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { lstat } from "node:fs/promises";
import { basename } from "node:path";
import { ALGORITHM_LABELS, ALGORITHMS, compareChecksum, extractChecksum, hashAll } from "../lib/checksum";

function FileSection({ path, expected }: { path: string; expected?: string }) {
  const { data, isLoading, error } = usePromise(hashAll, [path], { onError: () => undefined });
  const match = data ? compareChecksum(expected, data) : { kind: "none" as const };
  const subtitle =
    match.kind === "match"
      ? `✓ Matches the clipboard (${ALGORITHM_LABELS[match.algorithm]})`
      : match.kind === "mismatch"
        ? `✗ Doesn't match the clipboard (${ALGORITHM_LABELS[match.algorithm]})`
        : undefined;

  if (error) {
    return (
      <List.Section title={basename(path)}>
        <List.Item
          title="Couldn't read this file"
          subtitle={error.message}
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
        />
      </List.Section>
    );
  }
  return (
    <List.Section title={basename(path)} subtitle={isLoading ? "Hashing…" : subtitle}>
      {ALGORITHMS.map((a) => {
        const value = data?.[a];
        const isCompared = match.kind !== "none" && match.algorithm === a;
        return (
          <List.Item
            key={`${path}-${a}`}
            title={ALGORITHM_LABELS[a]}
            subtitle={value ? `${value.slice(0, 48)}${value.length > 48 ? "…" : ""}` : "…"}
            icon={
              isCompared
                ? match.kind === "match"
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : { source: Icon.XMarkCircle, tintColor: Color.Red }
                : Icon.Fingerprint
            }
            actions={
              value && (
                <ActionPanel>
                  <Action.CopyToClipboard title={`Copy ${ALGORITHM_LABELS[a]}`} content={value} />
                  <Action.CopyToClipboard
                    title="Copy in Shasum Format"
                    content={`${value}  ${basename(path)}`}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel>
              )
            }
          />
        );
      })}
    </List.Section>
  );
}

async function splitFiles(paths: string[]) {
  const files: string[] = [];
  const folders: string[] = [];
  for (const p of paths) {
    ((await lstat(p)).isDirectory() ? folders : files).push(p);
  }
  return { files, folders };
}

/** Checksums for the selected files. Folders are listed as skipped rather than failing. */
export function ChecksumList({ paths }: { paths: string[] }) {
  const clip = usePromise(async () => extractChecksum((await Clipboard.readText()) ?? ""), [], {
    onError: () => undefined,
  });
  const split = usePromise(splitFiles, [paths], { onError: () => undefined });
  const files = split.data?.files ?? [];
  const folders = split.data?.folders ?? [];
  return (
    <List
      navigationTitle="Checksums"
      isLoading={clip.isLoading || split.isLoading}
      searchBarPlaceholder="Copy a checksum first to compare it"
    >
      {!split.isLoading && files.length === 0 && (
        <List.EmptyView
          icon={Icon.Fingerprint}
          title="Select files to checksum"
          description="Folders don't have a checksum. Zip a folder first to get one."
        />
      )}
      {files.map((p) => (
        <FileSection key={p} path={p} expected={clip.data} />
      ))}
      {folders.length > 0 && files.length > 0 && (
        <List.Section title="Skipped">
          {folders.map((f) => (
            <List.Item key={f} title={basename(f)} subtitle="Folders don't have a checksum" icon={Icon.Folder} />
          ))}
        </List.Section>
      )}
    </List>
  );
}
