import { Action, ActionPanel, Clipboard, Detail, Icon, Keyboard } from "@raycast/api";
import { useEffect, useState } from "react";
import { formatFileSize } from "$lib/utils";
import type { BridgeDeps } from "$lib/voyager/bridge";
import { folderTreeMarkdown } from "$lib/voyager/folder-tree";
import { openWithSystemApp, revealInFinder } from "$lib/voyager/launcher";
import { readTextPreview } from "$lib/voyager/preview";
import { getThumbnail, THUMBNAIL_PIXELS } from "$lib/voyager/thumbnails";

const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".tiff", ".tif", ".ico", ".svg"];

export type EntryDetailPageEntry = {
  name: string;
  path: string;
  kind: "folder" | "file" | "package";
  size?: number;
  modifiedAt?: Date;
  tags?: { name: string; colorCode: number }[];
};

export type EntryDetailPageProps = {
  entry: EntryDetailPageEntry;
  deps: BridgeDeps;
};

/** Detail view for one item. Folders show a tree, text shows contents, images show a thumbnail preview. */
export function EntryDetailPage({ entry, deps }: EntryDetailPageProps) {
  const [preview, setPreview] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    setPreview(undefined);
    buildPreview(deps, entry).then((markdown) => {
      if (!cancelled) setPreview(markdown);
    });
    return () => {
      cancelled = true;
    };
  }, [deps, entry]);

  return (
    <Detail
      navigationTitle={entry.name}
      markdown={preview}
      metadata={<Metadata entry={entry} />}
      actions={<DetailActions entry={entry} />}
    />
  );
}

async function buildPreview(deps: BridgeDeps, entry: EntryDetailPageEntry): Promise<string> {
  if (entry.kind === "folder") {
    return folderTreeMarkdown(deps, entry.path);
  }
  if (isImagePath(entry.path)) {
    const thumbnail = await getThumbnail(entry.path, THUMBNAIL_PIXELS.preview);
    if (thumbnail) return `![Preview](${thumbnail})`;
  } else {
    const preview = await readTextPreview(entry.path);
    if (preview) {
      const body = preview.text
        .split("\n")
        .map((line) => `    ${line}`)
        .join("\n");
      return body + (preview.truncated ? "\n\n_Preview truncated._" : "");
    }
  }
  return "_Preview not available._";
}

function isImagePath(path: string): boolean {
  const dot = path.lastIndexOf(".");
  if (dot < 0) return false;
  return IMAGE_EXTENSIONS.includes(path.slice(dot).toLowerCase());
}

const Metadata = ({ entry }: { entry: EntryDetailPageEntry }) => (
  <Detail.Metadata>
    <Detail.Metadata.Label title="Name" text={entry.name} />
    <Detail.Metadata.Label title="Path" text={entry.path} />
    <Detail.Metadata.Label title="Kind" text={entry.kind} />
    {entry.size !== undefined ? <Detail.Metadata.Label title="Size" text={formatFileSize(entry.size)} /> : null}
    {entry.modifiedAt ? <Detail.Metadata.Label title="Modified" text={entry.modifiedAt.toLocaleString()} /> : null}
    {entry.tags && entry.tags.length > 0 ? (
      <Detail.Metadata.TagList title="Tags">
        {entry.tags.map((tag) => (
          <Detail.Metadata.TagList.Item key={tag.name} text={tag.name} />
        ))}
      </Detail.Metadata.TagList>
    ) : null}
  </Detail.Metadata>
);

const DetailActions = ({ entry }: { entry: EntryDetailPageEntry }) => (
  <ActionPanel>
    <ActionPanel.Section>
      <Action
        title="Show in Finder"
        icon={Icon.MagnifyingGlass}
        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
        onAction={() => void revealInFinder(entry.path)}
      />
      {entry.kind !== "folder" ? (
        <Action
          title="Open with Default App"
          icon={Icon.ArrowRightCircle}
          shortcut={{ modifiers: ["cmd"], key: "return" }}
          onAction={() => void openWithSystemApp(entry.path)}
        />
      ) : null}
      <Action
        title="Copy Path"
        icon={Icon.Clipboard}
        shortcut={Keyboard.Shortcut.Common.Copy}
        onAction={() => void Clipboard.copy(entry.path)}
      />
    </ActionPanel.Section>
  </ActionPanel>
);
