import { ActionPanel, Action, Icon, Keyboard, showToast, Toast, openExtensionPreferences } from "@raycast/api";
import { SearchResult } from "../types";

interface KaomojiActionsProps {
  searchResult: SearchResult;
  primaryAction: Preferences["primaryAction"];
  isPinned: boolean;
  isRanked: boolean;
  toggleFavorite: (kaomoji: SearchResult) => void;
  addKaomoji: (kaomoji: SearchResult) => void;
  resetRanking: (kaomoji: SearchResult) => void;
  zoom?: (direction: "in" | "out" | "reset") => void;
}

// ⌘ on macOS, Ctrl on Windows, same keys as Emoji Search.
const cmd = (key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({
  macOS: { modifiers: ["cmd"], key },
  Windows: { modifiers: ["ctrl"], key },
});

export function KaomojiActions({
  searchResult,
  primaryAction,
  isPinned,
  isRanked,
  toggleFavorite,
  addKaomoji,
  resetRanking,
  zoom,
}: KaomojiActionsProps) {
  const pasteInActiveApp = (
    <Action.Paste
      title="Paste in Active App"
      content={searchResult.name}
      icon={Icon.Clipboard}
      onPaste={() => addKaomoji(searchResult)}
      key="paste-in-active-app"
    />
  );

  const copyToClipboard = (
    <Action.CopyToClipboard
      title="Copy to Clipboard"
      content={searchResult.name}
      icon={Icon.Clipboard}
      onCopy={() => addKaomoji(searchResult)}
      key="copy-to-clipboard"
    />
  );

  const handleToggleFavorite = () => {
    toggleFavorite(searchResult);
    showToast({
      title: isPinned ? "Unpinned from Favorites" : "Pinned to Favorites",
      style: Toast.Style.Success,
    });
  };

  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primaryAction === "copy-to-clipboard"
          ? [copyToClipboard, pasteInActiveApp]
          : [pasteInActiveApp, copyToClipboard]}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={isPinned ? "Unpin from Favorites" : "Pin to Favorites"}
          onAction={handleToggleFavorite}
          icon={isPinned ? Icon.StarDisabled : Icon.Star}
          shortcut={Keyboard.Shortcut.Common.Pin}
        />
        {isRanked && (
          <Action title="Reset Ranking" icon={Icon.ArrowCounterClockwise} onAction={() => resetRanking(searchResult)} />
        )}
      </ActionPanel.Section>
      {zoom && (
        <ActionPanel.Section>
          <Action title="Zoom in" icon={Icon.Plus} shortcut={cmd("+")} onAction={() => zoom("in")} />
          <Action title="Zoom out" icon={Icon.Minus} shortcut={cmd("-")} onAction={() => zoom("out")} />
          <Action title="Reset Zoom" icon={Icon.MagnifyingGlass} shortcut={cmd("0")} onAction={() => zoom("reset")} />
        </ActionPanel.Section>
      )}
      <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
    </ActionPanel>
  );
}
