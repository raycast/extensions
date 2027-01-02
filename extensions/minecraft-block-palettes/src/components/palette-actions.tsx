import { Action, ActionPanel, getPreferenceValues, Icon, Keyboard } from "@raycast/api";
import { Action$ } from "@muhammadrizo-y/raycast-toolkit/actions";
import type { GridZoom } from "@muhammadrizo-y/raycast-toolkit/hooks";
import type { Palette } from "../types";
import { blockListText, getPaletteBlocks, humanizeBlock, paletteUrl } from "../utils/blocks";

const SEARCH_BLOCK_KEYS = ["1", "2", "3", "4", "5", "6"] as const;

/** cmd/ctrl + 1-6, one shortcut per block of the palette. */
function searchBlockShortcut(index: number): Keyboard.Shortcut {
  const key = SEARCH_BLOCK_KEYS[index] ?? SEARCH_BLOCK_KEYS[SEARCH_BLOCK_KEYS.length - 1];
  return {
    macOS: { modifiers: ["cmd"], key },
    Windows: { modifiers: ["ctrl"], key },
  };
}

type PaletteActionsProps = {
  palette: Palette;
  imagePath?: string;
  /** Opens the detail view. Omitted inside the detail view itself. */
  onViewPalette?: () => void;
  /** Starts a search for one of the palette's blocks. */
  onSearchBlock?: (block: string) => void;
  onReload?: () => void;
  /** Grid zoom state. When provided, the zoom actions are added at the bottom of the panel. */
  zoom?: GridZoom;
};

export function PaletteActions({
  palette,
  imagePath,
  onViewPalette,
  onSearchBlock,
  onReload,
  zoom,
}: PaletteActionsProps) {
  const blocks = getPaletteBlocks(palette);
  const url = paletteUrl(palette.id);
  const { primaryAction } = getPreferenceValues<Preferences>();

  const showDetailsAction = onViewPalette ? (
    <Action title="Show Details" icon={Icon.Sidebar} onAction={onViewPalette} />
  ) : null;
  const openInBrowserAction = <Action.OpenInBrowser url={url} />;

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primaryAction === "open-in-browser" ? openInBrowserAction : showDetailsAction}
        {primaryAction === "open-in-browser" ? showDetailsAction : openInBrowserAction}
        {imagePath ? (
          <Action.CopyToClipboard
            title="Copy Palette Image"
            content={{ file: imagePath }}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        ) : null}
        <Action.CopyToClipboard
          title="Copy Block List"
          content={blockListText(palette)}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
        <Action.CopyToClipboard title="Copy Palette Link" content={url} shortcut={Keyboard.Shortcut.Common.CopyPath} />
      </ActionPanel.Section>

      {onSearchBlock ? (
        <ActionPanel.Section title="Find Similar Palettes">
          {blocks.map((block, index) => (
            <Action
              key={`${block}-${index}`}
              title={`Search "${humanizeBlock(block)}"`}
              icon={Icon.MagnifyingGlass}
              shortcut={searchBlockShortcut(index)}
              onAction={() => onSearchBlock(block)}
            />
          ))}
        </ActionPanel.Section>
      ) : null}

      {onReload ? (
        <ActionPanel.Section>
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onReload}
          />
        </ActionPanel.Section>
      ) : null}

      {zoom ? <Action$.ZoomActions zoom={zoom} /> : null}
    </ActionPanel>
  );
}
