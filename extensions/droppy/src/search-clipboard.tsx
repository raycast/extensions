import {
  Action,
  ActionPanel,
  Clipboard,
  closeMainWindow,
  getFrontmostApplication,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
} from "@raycast/api";
import { runAppleScript, useCachedPromise, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { DroppyGate } from "./components/DroppyGate";
import { failedWithoutData, LoadFailure } from "./components/LoadFailure";
import {
  ClipDetail,
  ClipFilter,
  clipIcon,
  ClipPage,
  ClipSummary,
  clipTitle,
  filePath,
  getClip,
  looksLikeCode,
  searchClips,
  TYPE_LABEL,
} from "./lib/clipboard";
import { openDroppyLink, tool } from "./lib/droppy";
import { showDroppyFailure, withToast } from "./lib/feedback";
import { useLiveRefresh } from "./lib/hooks";
import { colorSwatch, markdownImage } from "./lib/images";
import { daySection, escapeMarkdown, formatBytes, formatFullDate, parseDate, relativeTime } from "./lib/format";
import { DroppyBlue, Glyph, tinted } from "./lib/theme";

export default function Command() {
  return (
    <DroppyGate scopes={["clipboard"]}>
      <ClipboardHistory />
    </DroppyGate>
  );
}

const SECTION_ORDER = ["Pinned", "Today", "Yesterday", "This Week", "Earlier"] as const;

function ClipboardHistory() {
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState<ClipFilter>("all");
  const [selectedID, setSelectedID] = useState<string | null>(null);

  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    (query: string, kind: ClipFilter) => searchClips(query, kind),
    [searchText, filter],
    { keepPreviousData: true, onError: (error) => showDroppyFailure(error) },
  );
  // New copies show up while the list is open, like Droppy's own window.
  useLiveRefresh(revalidate, 4000, true, isLoading);

  const { data: detail, isLoading: isLoadingDetail } = useCachedPromise(
    (id: string) => getClip(id),
    [selectedID ?? ""],
    {
      execute: !!selectedID,
      keepPreviousData: false,
      onError: () => undefined,
    },
  );

  const { data: frontmost } = usePromise(getFrontmostApplication);

  const sections = useMemo(() => {
    const groups = new Map<string, ClipSummary[]>();
    for (const item of data?.items ?? []) {
      const key = item.is_pinned ? "Pinned" : daySection(parseDate(item.date));
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return SECTION_ORDER.filter((key) => groups.has(key)).map((key) => ({ title: key, items: groups.get(key)! }));
  }, [data]);

  const setPinned = async (clip: ClipSummary, pinned: boolean) => {
    await withToast({ working: pinned ? "Pinning" : "Unpinning", done: pinned ? "Pinned" : "Unpinned" }, () =>
      mutate(tool("clipboard_set_pinned", { ids: [clip.id], pinned }), {
        optimisticUpdate: (page) =>
          updateItems(page, (item) => (item.id === clip.id ? { ...item, is_pinned: pinned } : item)),
      }),
    );
  };

  const remove = async (clip: ClipSummary) => {
    await withToast({ working: "Deleting Item", done: "Deleted", asksInDroppy: true }, () =>
      mutate(tool("clipboard_delete_items", { ids: [clip.id] }), {
        optimisticUpdate: (page) => page && { ...page, items: page.items.filter((item) => item.id !== clip.id) },
        shouldRevalidateAfter: true,
      }),
    );
  };

  const clearHistory = async () => {
    await withToast(
      { working: "Clearing History", done: "Cleared, pinned and favorite items kept", asksInDroppy: true },
      () => mutate(tool("clipboard_clear_history", { keep_pinned_and_favorites: true })),
    );
  };

  const hasQuery = searchText.trim().length > 0;
  // A failed read with nothing cached says so, instead of looking like an empty history.
  const failed = failedWithoutData(error, data !== undefined);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={(data?.items.length ?? 0) > 0}
      filtering={false}
      throttle
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search clipboard history"
      onSelectionChange={(id) => setSelectedID(id)}
      searchBarAccessory={<FilterDropdown onChange={setFilter} />}
    >
      {sections.map((section) => (
        <List.Section
          key={section.title}
          title={section.title}
          subtitle={section.title === "Pinned" ? String(section.items.length) : undefined}
        >
          {section.items.map((clip) => (
            <ClipItem
              key={clip.id}
              clip={clip}
              detail={detail?.id === clip.id ? detail : undefined}
              isLoadingDetail={isLoadingDetail && selectedID === clip.id}
              frontmostName={frontmost?.name}
              onPin={setPinned}
              onDelete={remove}
              onClear={clearHistory}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      ))}
      {failed ? (
        <LoadFailure error={error} onRetry={revalidate} title="Couldn't Load Your Clipboard History" />
      ) : (
        <List.EmptyView
          icon={hasQuery ? tinted(Icon.MagnifyingGlass) : tinted(Icon.Clipboard)}
          title={hasQuery ? "No Matches" : "Nothing Copied Yet"}
          description={
            hasQuery
              ? `Nothing in your clipboard history matches “${searchText.trim()}”.`
              : "Copy something on your Mac and it appears here, ready to paste again."
          }
          actions={
            <ActionPanel>
              <Action
                title="Open Clipboard in Droppy"
                icon={Icon.AppWindow}
                onAction={() => openDroppyLink("clipboard/open")}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function updateItems(page: ClipPage | undefined, transform: (item: ClipSummary) => ClipSummary): ClipPage | undefined {
  return page && { ...page, items: page.items.map(transform) };
}

function FilterDropdown({ onChange }: { onChange: (filter: ClipFilter) => void }) {
  return (
    <List.Dropdown tooltip="Filter by Type" storeValue onChange={(value) => onChange(value as ClipFilter)}>
      <List.Dropdown.Item title="All Items" value="all" icon={Icon.Clipboard} />
      <List.Dropdown.Section>
        <List.Dropdown.Item title="Pinned" value="pinned" icon={Icon.Tack} />
        <List.Dropdown.Item title="Favorites" value="favorites" icon={Icon.Star} />
      </List.Dropdown.Section>
      <List.Dropdown.Section>
        <List.Dropdown.Item title="Text" value="text" icon={Icon.Text} />
        <List.Dropdown.Item title="Links" value="url" icon={Icon.Link} />
        <List.Dropdown.Item title="Images" value="image" icon={Icon.Image} />
        <List.Dropdown.Item title="Files" value="file" icon={Icon.Document} />
        <List.Dropdown.Item title="Colors" value="color" icon={Icon.CircleFilled} />
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}

type ClipItemProps = {
  clip: ClipSummary;
  detail?: ClipDetail;
  isLoadingDetail: boolean;
  frontmostName?: string;
  onPin: (clip: ClipSummary, pinned: boolean) => void;
  onDelete: (clip: ClipSummary) => void;
  onClear: () => void;
  onRefresh: () => void;
};

function ClipItem({
  clip,
  detail,
  isLoadingDetail,
  frontmostName,
  onPin,
  onDelete,
  onClear,
  onRefresh,
}: ClipItemProps) {
  const date = parseDate(clip.date);
  const file = filePath(clip);
  const quickLookPath = file ?? detail?.imagePath;
  const accessories: List.Item.Accessory[] = [];
  if (clip.is_favorite) accessories.push({ icon: Glyph.favorite, tooltip: "Favorite" });
  if (clip.is_pinned) accessories.push({ icon: Glyph.pinned, tooltip: "Pinned" });
  accessories.push({ text: relativeTime(date), tooltip: formatFullDate(date) });

  return (
    <List.Item
      id={clip.id}
      icon={clipIcon(clip)}
      title={clipTitle(clip)}
      accessories={accessories}
      quickLook={quickLookPath ? { path: quickLookPath, name: clipTitle(clip) } : undefined}
      detail={<ClipDetailView clip={clip} detail={detail} isLoading={isLoadingDetail} />}
      actions={
        <ClipActions
          clip={clip}
          detail={detail}
          frontmostName={frontmostName}
          quickLook={!!quickLookPath}
          onPin={onPin}
          onDelete={onDelete}
          onClear={onClear}
          onRefresh={onRefresh}
        />
      }
    />
  );
}

// MARK: - Detail

function clipMarkdown(clip: ClipSummary, detail?: ClipDetail): string {
  if (clip.hidden) {
    return "### Hidden in Droppy\n\nYou blurred this item in Droppy, so its content stays private here too.";
  }
  switch (clip.type) {
    case "color": {
      const hex = detail?.hex ?? clip.preview ?? "";
      const swatch = hex ? colorSwatch(hex) : undefined;
      // The swatch alone: its hex and RGB values sit in the metadata below, so nothing is cut off.
      return swatch ? markdownImage(swatch, 120, hex) : `## ${hex.toUpperCase()}`;
    }
    case "image": {
      if (detail?.imagePath) {
        const text = detail.ocr_text?.trim();
        return [markdownImage(detail.imagePath, 260), text ? `---\n\n${escapeMarkdown(text.slice(0, 4000))}` : ""]
          .filter(Boolean)
          .join("\n\n");
      }
      return detail?.image_error ? `_${escapeMarkdown(detail.image_error)}_` : "";
    }
    case "file": {
      const file = filePath(clip);
      if (!file) return "";
      const isImage = /\.(png|jpe?g|gif|heic|webp|tiff?|bmp)$/i.test(file);
      return [isImage ? markdownImage(file, 240) : "", `\`${file}\``].filter(Boolean).join("\n\n");
    }
    case "url": {
      const url = detail?.url ?? clip.preview ?? clip.title;
      let host = url;
      try {
        host = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        // Not a parseable address: show it as written.
      }
      return `## ${escapeMarkdown(host)}\n\n[${escapeMarkdown(url)}](${url})`;
    }
    case "object":
      return `### ${escapeMarkdown(clip.source_app ?? "App Clip")}\n\nAn app-specific clip, such as a design layer. Copy it and paste it back into ${escapeMarkdown(clip.source_app ?? "its app")}.`;
    default: {
      const text = detail?.content ?? clip.preview ?? "";
      if (looksLikeCode(text, clip.source_app)) return `\`\`\`\n${text.replace(/```/g, "ʼʼʼ")}\n\`\`\``;
      return escapeMarkdown(text);
    }
  }
}

function ClipDetailView({ clip, detail, isLoading }: { clip: ClipSummary; detail?: ClipDetail; isLoading: boolean }) {
  const date = parseDate(clip.date);
  const file = filePath(clip);
  const length = detail?.length ?? (clip.type === "text" ? (clip.preview?.length ?? 0) : undefined);
  return (
    <List.Item.Detail
      isLoading={isLoading}
      markdown={clipMarkdown(clip, detail)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Type" text={TYPE_LABEL[clip.type]} icon={clipIcon(clip)} />
          {clip.type === "color" && (detail?.hex ?? clip.preview) ? (
            <List.Item.Detail.Metadata.Label title="Hex" text={(detail?.hex ?? clip.preview ?? "").toUpperCase()} />
          ) : null}
          {clip.type === "color" && detail?.rgb ? (
            <List.Item.Detail.Metadata.Label title="RGB" text={detail.rgb} />
          ) : null}
          {clip.source_app ? <List.Item.Detail.Metadata.Label title="Copied From" text={clip.source_app} /> : null}
          <List.Item.Detail.Metadata.Label title="Copied" text={formatFullDate(date)} />
          {clip.type === "text" && length !== undefined ? (
            <List.Item.Detail.Metadata.Label
              title="Characters"
              text={`${length.toLocaleString("en-US")}${detail?.clipped ? " (preview shortened)" : ""}`}
            />
          ) : null}
          {detail?.image ? (
            <List.Item.Detail.Metadata.Label
              title="Dimensions"
              text={`${detail.image.original_width} × ${detail.image.original_height}`}
            />
          ) : null}
          {file && detail?.size_bytes !== undefined ? (
            <List.Item.Detail.Metadata.Label title="Size" text={formatBytes(detail.size_bytes)} />
          ) : null}
          {file && detail?.exists === false ? (
            <List.Item.Detail.Metadata.Label title="File" text="Moved or deleted" icon={Glyph.warning} />
          ) : null}
          {clip.tag || clip.is_pinned || clip.is_favorite ? (
            <List.Item.Detail.Metadata.TagList title="Marked">
              {clip.is_pinned ? <List.Item.Detail.Metadata.TagList.Item text="Pinned" color={DroppyBlue} /> : null}
              {clip.is_favorite ? <List.Item.Detail.Metadata.TagList.Item text="Favorite" color="#E0A400" /> : null}
              {clip.tag ? <List.Item.Detail.Metadata.TagList.Item text={clip.tag} /> : null}
            </List.Item.Detail.Metadata.TagList>
          ) : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

// MARK: - Actions

/**
 * The full text of a text, link or color clip; fetched when the detail has
 * not arrived yet. Undefined when Droppy has to put the clip back itself:
 * images, app clips, and text longer than the preview Droppy returned
 * (`clipped`), whose ending the preview leaves out.
 */
async function clipText(clip: ClipSummary, detail?: ClipDetail): Promise<string | undefined> {
  const full = detail ?? (await getClip(clip.id));
  if (full.clipped) return undefined;
  if (clip.type === "url") return full.url ?? clip.preview ?? undefined;
  if (clip.type === "color") return full.hex ?? clip.preview ?? undefined;
  if (clip.type === "text") return full.content ?? clip.preview ?? undefined;
  return undefined;
}

/** Puts the clip on the clipboard: text through Raycast, everything else through Droppy, exactly as copied. */
async function copyClip(clip: ClipSummary, detail?: ClipDetail): Promise<void> {
  const file = filePath(clip);
  if (clip.type === "file" && file) {
    await Clipboard.copy({ file });
    return;
  }
  const text = await clipText(clip, detail);
  if (text !== undefined) {
    await Clipboard.copy(text);
    return;
  }
  await tool("clipboard_copy_item", { id: clip.id });
}

async function pasteClip(clip: ClipSummary, detail?: ClipDetail): Promise<void> {
  const file = filePath(clip);
  if (clip.type === "file" && file) {
    await Clipboard.paste({ file });
    return;
  }
  const text = await clipText(clip, detail);
  if (text !== undefined) {
    await Clipboard.paste(text);
    return;
  }
  // Images, app clips and long text: Droppy puts the whole original back, then Command-V pastes it where you were.
  await tool("clipboard_copy_item", { id: clip.id });
  await closeMainWindow();
  await runAppleScript('tell application "System Events" to keystroke "v" using command down');
}

function ClipActions({
  clip,
  detail,
  frontmostName,
  quickLook,
  onPin,
  onDelete,
  onClear,
  onRefresh,
}: {
  clip: ClipSummary;
  detail?: ClipDetail;
  frontmostName?: string;
  quickLook: boolean;
  onPin: (clip: ClipSummary, pinned: boolean) => void;
  onDelete: (clip: ClipSummary) => void;
  onClear: () => void;
  onRefresh: () => void;
}) {
  const { primaryAction } = getPreferenceValues<Preferences.SearchClipboard>();
  const file = filePath(clip);
  const url = clip.type === "url" ? (detail?.url ?? clip.preview ?? undefined) : undefined;

  const paste = (
    <Action
      key="paste"
      title={frontmostName ? `Paste to ${frontmostName}` : "Paste to Active App"}
      icon={Icon.Clipboard}
      onAction={async () => {
        try {
          await pasteClip(clip, detail);
        } catch (error) {
          await showDroppyFailure(error, "Couldn't Paste");
        }
      }}
    />
  );
  const copy = (
    <Action
      key="copy"
      title="Copy to Clipboard"
      icon={Icon.CopyClipboard}
      onAction={async () => {
        await withToast({ working: "Copying", done: "Copied to Clipboard" }, () => copyClip(clip, detail));
      }}
    />
  );
  const primary = primaryAction === "copy" ? [copy, paste] : [paste, copy];

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary}
        {url ? <Action.OpenInBrowser url={url} shortcut={{ modifiers: ["cmd", "shift"], key: "b" }} /> : null}
        {file ? <Action.ShowInFinder path={file} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} /> : null}
        {quickLook ? <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} /> : null}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={clip.is_pinned ? "Unpin" : "Pin"}
          icon={clip.is_pinned ? Icon.TackDisabled : Icon.Tack}
          shortcut={Keyboard.Shortcut.Common.Pin}
          onAction={() => onPin(clip, !clip.is_pinned)}
        />
        {clip.type === "image" && detail?.ocr_text ? (
          <Action.CopyToClipboard
            title="Copy Recognized Text"
            content={detail.ocr_text}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        ) : null}
        {clip.type === "color" && detail?.rgb ? (
          <Action.CopyToClipboard title="Copy as RGB" content={detail.rgb} shortcut={Keyboard.Shortcut.Common.Copy} />
        ) : null}
        <Action
          title="Open Clipboard in Droppy"
          icon={Icon.AppWindow}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => openDroppyLink("clipboard/open")}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRefresh}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Delete Item"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => onDelete(clip)}
        />
        <Action
          title="Clear History"
          icon={Icon.XMarkCircle}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.RemoveAll}
          onAction={onClear}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
