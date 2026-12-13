import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  getSelectedText,
  Grid,
  Icon,
  Keyboard,
  showToast,
  Toast,
  type LaunchProps,
} from "@raycast/api";
import { useFrecencySorting, useLocalStorage } from "@raycast/utils";
import { GridZoomActions } from "./components/grid-zoom-actions";
import { useGridZoom } from "./hooks/use-grid-zoom";
import { characterDisplayName } from "./utils/character-display-name";
import {
  CHARACTER_SETS,
  getAllCharacterEntries,
  getCharacterEntries,
  parseInput,
  type CharacterEntry,
  type CharacterSetId,
} from "./utils/character-mappings";
import { characterName } from "./utils/character-names";
import { glyphSource } from "./utils/glyph";

const DISABLED_SETS_KEY = "disabled-character-sets";
const PINNED_CHARACTERS_KEY = "pinned-characters";
const FRECENCY_NAMESPACE = "characters";

/** Shared references so the storage hooks keep stable values before they finish loading. */
const EMPTY_SETS: string[] = [];
const EMPTY_PINNED: string[] = [];

function singleCharacter(value: string | undefined): string | null {
  if (!value) {
    return null;
  }
  const characters = Array.from(value.trim());
  return characters.length === 1 ? characters[0] : null;
}

function matchesSearch(entry: CharacterEntry, query: string): boolean {
  return (
    characterDisplayName(entry.char).toLowerCase().includes(query) ||
    characterName(entry.char).toLowerCase().includes(query) ||
    entry.code.toLowerCase().includes(query) ||
    entry.char.toLowerCase().includes(query) ||
    entry.sets.some((set) => set.toLowerCase().includes(query))
  );
}

function Command(props: LaunchProps<{ arguments: Arguments.InsertAccentedCharacter }>) {
  const argument = props.arguments.character ?? "";
  const [baseChar, setBaseChar] = useState<string | null>(() => singleCharacter(argument));
  const [searchText, setSearchText] = useState("");
  const [selectionLoading, setSelectionLoading] = useState(argument.trim() === "");
  const zoom = useGridZoom({ cache: "grid-zoom", default: 5, min: 3 });

  const { sortByUsageFrequency } = getPreferenceValues<Preferences>();
  const { primaryAction } = getPreferenceValues<Preferences.InsertAccentedCharacter>();

  const { value: disabledSets, isLoading: setsLoading } = useLocalStorage<string[]>(DISABLED_SETS_KEY, EMPTY_SETS);
  const {
    value: pinnedCharacters,
    isLoading: pinsLoading,
    setValue: setPinnedCharacters,
  } = useLocalStorage<string[]>(PINNED_CHARACTERS_KEY, EMPTY_PINNED);

  useEffect(() => {
    if (argument.trim() !== "") {
      if (singleCharacter(argument) === null) {
        void showToast({ title: "Enter a single character", style: Toast.Style.Failure });
      }
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const selected = await getSelectedText();
        if (cancelled) {
          return;
        }
        const characters = Array.from(selected.trim());
        if (characters.length === 1) {
          setBaseChar(characters[0]);
        } else if (characters.length > 1) {
          await showToast({ title: "Select only one character", style: Toast.Style.Failure });
        }
      } catch {
        // No text selected — browse all characters instead.
      } finally {
        if (!cancelled) {
          setSelectionLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [argument]);

  const enabledIds = useMemo(() => {
    const disabled = new Set(disabledSets ?? []);
    return CHARACTER_SETS.filter((set) => !disabled.has(set.id)).map((set) => set.id);
  }, [disabledSets]);

  const selectedSets = useMemo<"ALL" | CharacterSetId[]>(
    () => (enabledIds.length === CHARACTER_SETS.length ? "ALL" : enabledIds),
    [enabledIds],
  );

  const baseEntries = useMemo(() => {
    if (baseChar === null) {
      return null;
    }
    const parsed = parseInput(baseChar);
    return parsed ? getCharacterEntries(parsed.key, selectedSets, parsed.uppercase) : [];
  }, [baseChar, selectedSets]);

  const allEntries = useMemo(() => {
    if (baseChar !== null) {
      return [];
    }
    return getAllCharacterEntries(selectedSets)
      .map((entry) => ({ entry, name: characterDisplayName(entry.char).toLowerCase() }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ entry }) => entry);
  }, [baseChar, selectedSets]);

  const entries = baseEntries ?? allEntries;

  const {
    data: rankedEntries,
    visitItem,
    resetRanking,
  } = useFrecencySorting(entries, {
    key: (entry) => entry.char,
    namespace: FRECENCY_NAMESPACE,
  });
  const displayed = sortByUsageFrequency ? rankedEntries : entries;

  const query = searchText.trim().toLowerCase();
  const filteredEntries = useMemo(
    () => (query === "" ? displayed : displayed.filter((entry) => matchesSearch(entry, query))),
    [displayed, query],
  );

  const pinnedSet = new Set(pinnedCharacters ?? []);
  const pinOrder = new Map((pinnedCharacters ?? []).map((char, index) => [char, index]));
  const pinnedEntries = filteredEntries
    .filter((entry) => pinnedSet.has(entry.char))
    .sort((a, b) => (pinOrder.get(a.char) ?? 0) - (pinOrder.get(b.char) ?? 0));
  const characterEntries = filteredEntries.filter((entry) => !pinnedSet.has(entry.char));

  const recordUsage = (entry: CharacterEntry) => {
    if (sortByUsageFrequency) {
      void visitItem(entry);
    }
  };

  const togglePin = (char: string) => {
    const current = pinnedCharacters ?? [];
    void setPinnedCharacters(current.includes(char) ? current.filter((pinned) => pinned !== char) : [...current, char]);
  };

  const renderItems = (items: CharacterEntry[]) =>
    items.map((entry) => {
      const displayName = characterDisplayName(entry.char);
      const isPinned = pinnedSet.has(entry.char);

      const pasteAction = (
        <Action.Paste
          key="paste"
          title="Paste"
          content={entry.char}
          shortcut={{
            Windows: { modifiers: ["ctrl", "shift"], key: "v" },
            macOS: { modifiers: ["cmd", "shift"], key: "v" },
          }}
          onPaste={() => recordUsage(entry)}
        />
      );
      const copyAction = (
        <Action.CopyToClipboard
          key="copy"
          content={entry.char}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onCopy={() => recordUsage(entry)}
        />
      );

      return (
        <Grid.Item
          key={`${entry.char}-${entry.sets.join("|")}`}
          content={{
            value: { source: glyphSource(entry.char), tintColor: Color.PrimaryText },
            tooltip: characterName(entry.char),
          }}
          title={displayName}
          subtitle={entry.code}
          accessory={{ icon: Icon.Info, tooltip: entry.sets.join(", ") }}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                {primaryAction === "paste" ? [pasteAction, copyAction] : [copyAction, pasteAction]}
                <Action.CopyToClipboard
                  title="Copy Unicode"
                  content={entry.code}
                  shortcut={Keyboard.Shortcut.Common.CopyName}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title={isPinned ? "Unpin Character" : "Pin Character"}
                  icon={isPinned ? Icon.TackDisabled : Icon.Tack}
                  shortcut={Keyboard.Shortcut.Common.Pin}
                  onAction={() => togglePin(entry.char)}
                />
                <Action.CreateSnippet
                  snippet={{ text: entry.char, name: displayName }}
                  shortcut={Keyboard.Shortcut.Common.Save}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title="Reset Ranking"
                  icon={Icon.ArrowCounterClockwise}
                  onAction={() => void resetRanking(entry)}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                />
              </ActionPanel.Section>
              <GridZoomActions zoom={zoom} />
            </ActionPanel>
          }
        />
      );
    });

  const content: ReactNode[] = [];
  if (!selectionLoading && !setsLoading && !pinsLoading) {
    if (pinnedEntries.length > 0) {
      content.push(
        <Grid.Section key="pinned" title="Pinned" subtitle={String(pinnedEntries.length)}>
          {renderItems(pinnedEntries)}
        </Grid.Section>,
      );
    }
    if (characterEntries.length > 0) {
      content.push(
        <Grid.Section key="characters" title="Characters" subtitle={String(characterEntries.length)}>
          {renderItems(characterEntries)}
        </Grid.Section>,
      );
    }
    if (content.length === 0) {
      const baseParsed = baseChar === null ? null : parseInput(baseChar);
      const trimmedQuery = searchText.trim();
      let title: string;
      let description: string;

      if (enabledIds.length === 0) {
        title = "No character sets enabled";
        description = "Enable at least one character set in the Manage Character Sets command.";
      } else if (baseChar !== null && baseParsed === null) {
        title = `No options for “${baseChar}”`;
        description = "Quick Accent has no options for this character.";
      } else if (trimmedQuery !== "") {
        title = `No matches for “${trimmedQuery}”`;
        description =
          baseChar === null
            ? "Try a different name, code point, or character set."
            : `No options for “${baseChar}” match your search.`;
      } else if (baseChar !== null) {
        title = `No options for “${baseChar}”`;
        description = "The character is not included in any enabled character set.";
      } else {
        title = "No characters";
        description = "The enabled character sets do not provide any characters.";
      }

      content.push(<Grid.EmptyView key="empty" title={title} description={description} />);
    }
  }

  return (
    <Grid
      columns={zoom.columns}
      filtering={false}
      isLoading={selectionLoading || setsLoading || pinsLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={baseChar === null ? "Search all characters…" : `Search options for “${baseChar}”…`}
    >
      {content}
    </Grid>
  );
}

export default Command;
