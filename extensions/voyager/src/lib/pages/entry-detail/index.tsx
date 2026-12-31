import { Detail } from "@raycast/api";
import { useEffect, useState, type ReactNode } from "react";
import { useReadableFile } from "$lib/components/shared/file-actions";
import { SharedActionPanel } from "$lib/components/shared/action-panel";
import { formatFileSize } from "$lib/utils";
import type { BridgeDeps } from "$lib/voyager/bridge";
import { folderTreeMarkdown } from "$lib/voyager/folder-tree";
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
  containingFolder?: ReactNode;
  onOpenInVoyager: () => void;
};

/** Detail view for one item. Folders show a tree, text shows contents, images show a thumbnail preview. */
export function EntryDetailPage({ entry, deps, containingFolder, onOpenInVoyager }: EntryDetailPageProps) {
  const file = useReadableFile(entry.kind === "file" ? entry.path : undefined);
  const [preview, setPreview] = useState<string | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    setPreview(undefined);
    void buildPreview(deps, entry, controller.signal)
      .catch(() => "_Preview not available._")
      .then((markdown) => {
        if (!controller.signal.aborted) setPreview(markdown);
      });
    return () => controller.abort();
  }, [deps, entry]);

  return (
    <Detail
      navigationTitle={entry.name}
      markdown={preview}
      isLoading={preview === undefined}
      metadata={<Metadata entry={entry} />}
      actions={
        <SharedActionPanel
          isDetail
          file={file}
          path={entry.path}
          plan={[
            { id: "open_in_voyager" },
            ...(entry.kind === "folder" ? [] : [{ id: "open_system" } as const]),
            { id: "copy_path", shortcut: "cmd+shift+c" },
          ]}
          containingFolder={containingFolder}
          onOpenInVoyager={onOpenInVoyager}
        />
      }
    />
  );
}

async function buildPreview(deps: BridgeDeps, entry: EntryDetailPageEntry, signal: AbortSignal): Promise<string> {
  if (entry.kind === "folder") {
    return folderTreeMarkdown(deps, entry.path);
  }
  if (isImagePath(entry.path)) {
    const thumbnail = await getThumbnail(entry.path, THUMBNAIL_PIXELS.preview, { signal });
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
