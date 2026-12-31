import { Action, ActionPanel, Color, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Cheatsheet, CheatsheetDraft } from "./domain/types";
import { createCheatsheetSearchIndex, searchCheatsheets } from "./domain/search";
import { comparableText } from "./domain/validation";
import { type UnreadableRecord } from "./storage/cheatsheetRepository";
import { cheatsheetRepository } from "./storage/raycastRepository";
import { CheatsheetActions, type CheatsheetActionHandlers } from "./components/CheatsheetActions";
import { CheatsheetForm } from "./components/CheatsheetForm";
import { ExportView } from "./components/ExportView";
import { RecordDetail } from "./components/RecordDetail";
import UnreadableView from "./unreadable-records";
import { describeError } from "./components/errorMessage";
import { showFailure, showSuccess } from "./components/notifications";

const ALL_CATEGORIES = "__all__";
const UNCATEGORIZED_CATEGORY = "__uncategorized__";
const CATEGORY_VALUE_PREFIX = "category:";
const CATEGORY_COLORS = [Color.Blue, Color.Green, Color.Orange, Color.Purple, Color.Magenta, Color.Red, Color.Yellow];

export default function ShowCheatsheets() {
  const { push, pop } = useNavigation();
  const [records, setRecords] = useState<Cheatsheet[]>([]);
  const [unreadable, setUnreadable] = useState<UnreadableRecord[]>([]);
  const [searchText, setSearchText] = useState("");
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | undefined>();

  const reload = useCallback(async (preferredId?: string) => {
    try {
      const snapshot = await cheatsheetRepository.loadLibrary();
      setRecords(snapshot.records);
      setUnreadable(snapshot.unreadable);
      setLoadError(undefined);
      setHasLoaded(true);
      setSelectedId((current) => {
        if (preferredId && snapshot.records.some((record) => record.id === preferredId)) {
          return preferredId;
        }
        if (current && !snapshot.records.some((record) => record.id === current)) {
          return undefined;
        }
        return current;
      });
    } catch (error) {
      setHasLoaded(true);
      setLoadError(describeError(error));
      await showFailure("Could not load your cheatsheets", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const retryLoad = useCallback(() => {
    setIsLoading(true);
    void reload();
  }, [reload]);

  const categoryOptions = useMemo(() => {
    const categories = new Map<string, string>();
    let hasUncategorized = false;
    for (const record of records) {
      if (!record.category) {
        hasUncategorized = true;
        continue;
      }
      const key = comparableText(record.category);
      if (!categories.has(key)) {
        categories.set(key, record.category);
      }
    }
    const options = [...categories.entries()]
      .sort((left, right) => left[1].localeCompare(right[1]))
      .map(([key, title]) => ({ value: `${CATEGORY_VALUE_PREFIX}${key}`, title }));
    return { options, hasUncategorized };
  }, [records]);

  useEffect(() => {
    if (categoryFilter === ALL_CATEGORIES) {
      return;
    }
    if (categoryFilter === UNCATEGORIZED_CATEGORY) {
      if (!categoryOptions.hasUncategorized) {
        setCategoryFilter(ALL_CATEGORIES);
      }
      return;
    }
    if (!categoryOptions.options.some((option) => option.value === categoryFilter)) {
      setCategoryFilter(ALL_CATEGORIES);
    }
  }, [categoryFilter, categoryOptions]);

  const filteredRecords = useMemo(() => {
    if (categoryFilter === ALL_CATEGORIES) {
      return records;
    }
    if (categoryFilter === UNCATEGORIZED_CATEGORY) {
      return records.filter((record) => !record.category);
    }
    const categoryKey = categoryFilter.slice(CATEGORY_VALUE_PREFIX.length);
    return records.filter((record) => comparableText(record.category) === categoryKey);
  }, [categoryFilter, records]);

  const searchIndex = useMemo(() => createCheatsheetSearchIndex(filteredRecords), [filteredRecords]);
  const results = useMemo(() => searchCheatsheets(searchIndex, searchText), [searchIndex, searchText]);

  const handlers: CheatsheetActionHandlers = {
    onCreate() {
      push(
        <CheatsheetForm
          mode="create"
          onSaved={async (outcome) => {
            setCategoryFilter(ALL_CATEGORIES);
            await reload(outcome.record.id);
            pop();
            await showSuccess("Cheatsheet saved", `“${outcome.record.title}” is in your library.`);
          }}
        />,
      );
    },
    onEdit(record) {
      push(
        <CheatsheetForm
          mode="edit"
          record={record}
          onSaved={async (outcome) => {
            setCategoryFilter(ALL_CATEGORIES);
            await reload(outcome.record.id);
            pop();
            if (!outcome.unchanged) {
              await showSuccess("Changes saved", `“${outcome.record.title}” was updated.`);
            }
          }}
        />,
      );
    },
    onDuplicate(record) {
      const initialDraft: CheatsheetDraft = {
        title: record.title,
        description: record.description,
        category: record.category,
        markdown: record.markdown,
      };
      push(
        <CheatsheetForm
          mode="create"
          initialDraft={initialDraft}
          onSaved={async (outcome) => {
            setCategoryFilter(ALL_CATEGORIES);
            await reload(outcome.record.id);
            pop();
            await showSuccess("Cheatsheet duplicated", `“${outcome.record.title}” is in your library.`);
          }}
        />,
      );
    },
    onExport(record) {
      push(<ExportView record={record} />);
    },
    async onDelete(record) {
      await cheatsheetRepository.delete(record.id);
      await reload();
    },
  };

  const unreadableCount = unreadable.length;
  const isFilteringCategory = categoryFilter !== ALL_CATEGORIES;
  const trimmedSearch = searchText.trim();
  const unreadableNote =
    unreadableCount > 0
      ? ` ${unreadableCount} other stored item${unreadableCount === 1 ? "" : "s"} could not be loaded.`
      : "";
  const emptyTitle = loadError
    ? "Could not load your cheatsheets"
    : records.length === 0
      ? unreadableCount > 0
        ? "No readable cheatsheets"
        : "No cheatsheets yet"
      : isFilteringCategory && !trimmedSearch
        ? "No cheatsheets in this category"
        : "No matching cheatsheets";
  const emptyDescription = loadError
    ? `${loadError} Nothing was changed. Try loading again.`
    : records.length === 0
      ? unreadableCount > 0
        ? `${unreadableCount} stored item${unreadableCount === 1 ? "" : "s"} could not be loaded. Nothing was changed or deleted; inspect the details to see what needs repair.`
        : "Your library only contains Markdown documents you create. Nothing is bundled or downloaded."
      : isFilteringCategory && !trimmedSearch
        ? "There are no cheatsheets in this category. Choose All to see the whole library, or create one."
        : `Nothing matches “${searchText}”${isFilteringCategory ? " in this category" : ""}. Try another word or clear the search.${unreadableNote}`;

  return (
    <List
      searchBarPlaceholder="Search titles, descriptions, categories and Markdown…"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Category"
          value={categoryFilter}
          onChange={setCategoryFilter}
          storeValue={false}
        >
          <List.Dropdown.Item title="All" value={ALL_CATEGORIES} icon={Icon.Filter} />
          {categoryOptions.options.map((option) => (
            <List.Dropdown.Item key={option.value} title={option.title} value={option.value} icon={Icon.Folder} />
          ))}
          {categoryOptions.hasUncategorized && (
            <List.Dropdown.Item title="Uncategorized" value={UNCATEGORIZED_CATEGORY} icon={Icon.Circle} />
          )}
        </List.Dropdown>
      }
      searchText={searchText}
      filtering={false}
      isLoading={isLoading || !hasLoaded}
      selectedItemId={selectedId}
      onSearchTextChange={setSearchText}
      onSelectionChange={(id) => setSelectedId(id ?? undefined)}
    >
      {results.map((record) => (
        <List.Item
          key={record.id}
          id={record.id}
          title={record.title}
          subtitle={record.description || undefined}
          icon={Icon.Document}
          keywords={[record.category, record.description].filter(Boolean)}
          accessories={[
            ...(record.category ? [{ tag: { value: record.category, color: categoryColor(record.category) } }] : []),
            { text: formatDate(record.updatedAt) },
          ]}
          actions={
            <CheatsheetActions
              record={record}
              handlers={handlers}
              onOpen={() =>
                push(
                  <RecordDetail
                    record={record}
                    onCreate={handlers.onCreate}
                    onLibraryChanged={reload}
                    onDelete={deleteFromDetail}
                  />,
                )
              }
            />
          }
        />
      ))}
      {loadError && records.length > 0 ? (
        <List.Section title="Could not refresh cheatsheets">
          <List.Item
            key="load-error"
            id="load-error"
            title="Could not refresh your cheatsheets"
            subtitle={loadError}
            icon={Icon.Warning}
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retryLoad} />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      {results.length > 0 && unreadableCount > 0 ? (
        <List.Section title={`${unreadableCount} stored item${unreadableCount === 1 ? "" : "s"} could not be loaded`}>
          <List.Item
            key="unreadable-records"
            id="unreadable-records"
            title="Some stored data could not be read"
            subtitle="Left intact and excluded from results"
            icon={Icon.Warning}
            actions={
              <ActionPanel>
                <Action
                  title="Show Unreadable Details"
                  icon={Icon.Info}
                  onAction={() => push(<UnreadableView items={unreadable} />)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}
      {results.length === 0 && (
        <List.EmptyView
          title={emptyTitle}
          description={emptyDescription}
          icon={loadError || unreadableCount > 0 ? Icon.Warning : Icon.Document}
          actions={
            <ActionPanel>
              {loadError && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retryLoad} />}
              {trimmedSearch && (
                <Action title="Clear Search" icon={Icon.XMarkCircle} onAction={() => setSearchText("")} />
              )}
              {isFilteringCategory && records.length > 0 && (
                <Action
                  title="Show All Categories"
                  icon={Icon.Filter}
                  onAction={() => setCategoryFilter(ALL_CATEGORIES)}
                />
              )}
              <Action
                title="Create Cheatsheet"
                icon={Icon.NewDocument}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={handlers.onCreate}
              />
              {unreadableCount > 0 && (
                <Action
                  title="Show Unreadable Details"
                  icon={Icon.Info}
                  onAction={() => push(<UnreadableView items={unreadable} />)}
                />
              )}
            </ActionPanel>
          }
        />
      )}
    </List>
  );

  async function deleteFromDetail(record: Cheatsheet) {
    await handlers.onDelete(record);
    pop();
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

function categoryColor(category: string): Color {
  let hash = 0;
  for (const character of comparableText(category)) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return CATEGORY_COLORS[hash % CATEGORY_COLORS.length];
}
