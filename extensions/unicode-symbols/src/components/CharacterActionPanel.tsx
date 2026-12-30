import { useMemo } from "react";
import { Action, ActionPanel, Form, Icon, Keyboard, getFrontmostApplication, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import type { Character } from "@/types";
import { primaryAction } from "@/lib/preferences";
import { useListContext } from "@/context/ListContext";
import { useCharacterFormatting } from "@/hooks/use-character-formatting";

function KeywordForm({
  item,
  initial,
  save,
}: {
  item: Character;
  initial: string;
  save: (code: number, value: string) => Promise<void>;
}) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={item.n}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Keywords"
            onSubmit={async ({ words }: { words: string }) => {
              try {
                await save(item.c, words);
                pop();
              } catch (error) {
                await showFailureToast(error, { title: "Could not save keywords" });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="words"
        title="Keywords"
        placeholder="Enter comma-separated keywords"
        defaultValue={initial}
        info="Separate keywords with commas. Clear the field to remove them."
      />
    </Form>
  );
}

export const CharacterActionPanel = ({ item, section }: { item: Character; section?: string }) => {
  // getFrontmostApplication can reject with "Cannot get bundle for application".
  // The paste action already falls back to "Active App", so skip the error toast.
  const { data: frontmostApp } = usePromise(getFrontmostApplication, [], { onError: () => {} });
  const { findHtmlEntity, setDatasetFilterAnd, filter } = useListContext();
  const html = findHtmlEntity(item.c);
  const formatting = useCharacterFormatting(item);

  const {
    keywords,
    saveKeywords,
    addToRecentlyUsedItems,
    isRecentlyUsed,
    clearRecentlyUsedItems,
    removeFromRecentlyUsedItems,
    addToFavorites,
    removeFromFavorites,
    clearFavorites,
    isFavorite,
  } = useListContext();
  const recentlyUsed = useMemo(() => isRecentlyUsed(item), [isRecentlyUsed, item]);
  const isItemFavorite = useMemo(() => isFavorite(item), [isFavorite, item]);

  const copyAction = useMemo(() => {
    return (
      <Action.CopyToClipboard
        title="Copy Character to Clipboard"
        content={item.v}
        onCopy={() => addToRecentlyUsedItems(item)}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
    );
  }, [item, addToRecentlyUsedItems]);

  const pasteAction = useMemo(() => {
    return (
      <Action.Paste
        title={`Paste Character to ${frontmostApp?.name || "Active App"}`}
        content={item.v}
        icon={frontmostApp ? { fileIcon: frontmostApp.path } : Icon.Clipboard}
        onPaste={() => addToRecentlyUsedItems(item)}
        shortcut={{
          macOS: { modifiers: ["cmd", "shift"], key: "v" },
          Windows: { modifiers: ["ctrl", "shift"], key: "v" },
        }}
      />
    );
  }, [frontmostApp, item, addToRecentlyUsedItems]);

  const saveAsSnippetAction = useMemo(() => {
    return (
      <Action.CreateSnippet
        snippet={{ text: item.v, name: item.n.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase()) }}
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "s" },
          Windows: { modifiers: ["ctrl"], key: "s" },
        }}
      />
    );
  }, [item]);

  const main = useMemo(() => {
    if (primaryAction === "copy") {
      return (
        <>
          {copyAction}
          {pasteAction}
          {saveAsSnippetAction}
        </>
      );
    }
    return (
      <>
        {pasteAction}
        {copyAction}
        {saveAsSnippetAction}
      </>
    );
  }, [primaryAction, copyAction, pasteAction, saveAsSnippetAction]);

  return (
    <ActionPanel>
      <ActionPanel.Section title="Main">{main}</ActionPanel.Section>
      <ActionPanel.Section title="Formats">
        <Action.CopyToClipboard
          title={`Copy "${formatting.hex}" (HEX) to Clipboard`}
          content={formatting.hex}
          onCopy={() => addToRecentlyUsedItems(item)}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "h" }, Windows: { modifiers: ["ctrl"], key: "h" } }}
        />
        <Action.CopyToClipboard
          title={`Copy "${formatting.unicodeEscape}" (Unicode Escape) to Clipboard`}
          content={formatting.unicodeEscape}
          shortcut={{ macOS: { modifiers: ["cmd"], key: "u" }, Windows: { modifiers: ["ctrl"], key: "u" } }}
        />
        {html ? (
          <Action.CopyToClipboard
            title={`Copy "${html}" (HTML Entity) to Clipboard`}
            content={html}
            onCopy={() => addToRecentlyUsedItems(item)}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "h" },
              Windows: { modifiers: ["ctrl", "shift"], key: "h" },
            }}
          />
        ) : null}
        <Action.CopyToClipboard
          title={`Copy "${formatting.htmlDecimal}" (HTML Decimal) to Clipboard`}
          content={formatting.htmlDecimal}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: html !== null ? "t" : "h" },
            Windows: { modifiers: ["ctrl", "shift"], key: html !== null ? "t" : "h" },
          }}
        />
      </ActionPanel.Section>
      {section && (
        <ActionPanel.Section title="Filter">
          {filter !== section && (
            <Action
              title={`Set Filter to "${section}"`}
              icon={Icon.Filter}
              onAction={() => setDatasetFilterAnd(section)}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "f" }, Windows: { modifiers: ["ctrl"], key: "f" } }}
            />
          )}
          {filter !== null && (
            <Action
              title={`Clear Filter (Show All Characters)`}
              icon={Icon.XMarkCircle}
              onAction={() => setDatasetFilterAnd(null)}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "f" },
                Windows: { modifiers: ["ctrl", "shift"], key: "f" },
              }}
            />
          )}
        </ActionPanel.Section>
      )}
      <ActionPanel.Section>
        <Action.Push
          title="Edit Search Keywords"
          icon={Icon.Tag}
          target={<KeywordForm item={item} initial={keywords[item.c]?.join(", ") ?? ""} save={saveKeywords} />}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Favorites">
        {isItemFavorite ? (
          <Action
            title="Remove from Favorites"
            icon={Icon.HeartDisabled}
            onAction={() => removeFromFavorites(item)}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "l" }, Windows: { modifiers: ["ctrl"], key: "l" } }}
          />
        ) : (
          <Action
            title="Add to Favorites"
            icon={Icon.Heart}
            onAction={() => addToFavorites(item)}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "l" }, Windows: { modifiers: ["ctrl"], key: "l" } }}
          />
        )}
        <Action
          title="Clear All Favorites"
          icon={Icon.Trash}
          onAction={() => clearFavorites()}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "l" },
            Windows: { modifiers: ["ctrl", "shift"], key: "l" },
          }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section title="Recently Used">
        {recentlyUsed ? (
          <>
            <Action
              title="Remove from Recently Used"
              icon={Icon.Trash}
              onAction={() => removeFromRecentlyUsedItems(item)}
              shortcut={{ macOS: { modifiers: ["cmd"], key: "j" }, Windows: { modifiers: ["ctrl"], key: "j" } }}
            />
            <Action
              title="Clear All Recently Used"
              icon={Icon.Trash}
              onAction={() => clearRecentlyUsedItems()}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "j" },
                Windows: { modifiers: ["ctrl", "shift"], key: "j" },
              }}
            />
          </>
        ) : null}
      </ActionPanel.Section>
      <ActionPanel.Section title="Browser">
        <Action.OpenInBrowser
          title="Open Character on Compart"
          url={`https://www.compart.com/en/unicode/U+${formatting.hex}`}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        <Action.OpenInBrowser
          title="Open Character on Unicode Explorer"
          url={`https://unicode-explorer.com/c/${formatting.hex}`}
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "o" },
            Windows: { modifiers: ["ctrl", "shift"], key: "o" },
          }}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
};
