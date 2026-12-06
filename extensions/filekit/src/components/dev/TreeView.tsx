import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, join } from "node:path";
import { useState } from "react";
import { saveNextTo } from "../../lib/actions/dev-flows";
import { directoryTree } from "../../lib/dev/tree";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";

/** A tree of the folder that respects .gitignore. Copy it, or save it as TREE.md. */
export function TreeView({ root, prefs }: { root: string; prefs: Preferences }) {
  const [depth, setDepth] = useState(4);
  const [hidden, setHidden] = useState(false);
  const [gitignore, setGitignore] = useState(true);
  const [foldersOnly, setFoldersOnly] = useState(false);
  const { data, isLoading, error } = usePromise(
    (dir: string, d: number, h: boolean, g: boolean, f: boolean) =>
      directoryTree(dir, { maxDepth: d, includeHidden: h, useGitignore: g, foldersOnly: f }),
    [root, depth, hidden, gitignore, foldersOnly],
    { onError: () => undefined },
  );
  const md = error ? `Couldn't read the folder: ${error.message}` : data ? `\`\`\`\n${data.text}\`\`\`` : "";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={`Tree of ${basename(root)}`}
      markdown={md}
      metadata={
        data && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Folders" text={data.folders.toLocaleString()} />
            <Detail.Metadata.Label title="Files" text={data.files.toLocaleString()} />
            <Detail.Metadata.Label title="Depth" text={String(depth)} />
            <Detail.Metadata.TagList title="Options">
              {gitignore && <Detail.Metadata.TagList.Item text=".gitignore" />}
              {hidden && <Detail.Metadata.TagList.Item text="hidden files" />}
              {foldersOnly && <Detail.Metadata.TagList.Item text="folders only" />}
            </Detail.Metadata.TagList>
            {data.truncated && <Detail.Metadata.Label title="Note" text="Stopped at 2,000 items" />}
          </Detail.Metadata>
        )
      }
      actions={
        data && (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Tree" content={data.text} />
            <Action
              title="Save as TREE.md"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={() =>
                saveNextTo(
                  join(root, "TREE.md"),
                  "TREE.md",
                  `# ${basename(root)}\n\n\`\`\`\n${data.text}\`\`\`\n`,
                  prefs,
                ).catch(showFailure)
              }
            />
            <ActionPanel.Section title="Options">
              <Action
                title="Deeper"
                icon={Icon.Plus}
                shortcut={{ modifiers: ["cmd"], key: "=" }}
                onAction={() => setDepth((d) => Math.min(12, d + 1))}
              />
              <Action
                title="Shallower"
                icon={Icon.Minus}
                shortcut={{ modifiers: ["cmd"], key: "-" }}
                onAction={() => setDepth((d) => Math.max(1, d - 1))}
              />
              <Action
                title={foldersOnly ? "Show Files" : "Folders Only"}
                icon={Icon.Folder}
                shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                onAction={() => setFoldersOnly((v) => !v)}
              />
              <Action
                title={hidden ? "Hide Hidden Files" : "Show Hidden Files"}
                icon={Icon.Eye}
                shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
                onAction={() => setHidden((v) => !v)}
              />
              <Action
                title={gitignore ? "Include Ignored Files" : "Hide Ignored Files"}
                icon={Icon.Filter}
                shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
                onAction={() => setGitignore((v) => !v)}
              />
            </ActionPanel.Section>
          </ActionPanel>
        )
      }
    />
  );
}
