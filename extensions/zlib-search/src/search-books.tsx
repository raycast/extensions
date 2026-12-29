import React, { useState } from "react";
import {
  ActionPanel,
  Action,
  List,
  showToast,
  getPreferenceValues,
  Icon,
  Color,
} from "@raycast/api";
import { useExec, useLocalStorage } from "@raycast/utils";
import {
  Book,
  QueueItem,
  QUEUE_STORAGE_KEY,
  LANGUAGES,
  bookLanguages,
  matchesLanguage,
  buildExecEnv,
  downloadWithToast,
  fileFormatArgs,
  matchesFileFormats,
  parseFileFormats,
  resolveZlibPath,
  runBulkDownload,
  websiteSearchUrl,
} from "./lib/zlib";
import Downloads from "./downloads";

interface SearchResult {
  books: Book[];
  page: number;
  total_pages: number;
}

const EMPTY_RESULT: SearchResult = { books: [], page: 0, total_pages: 0 };

export default function Command() {
  const [searchText, setSearchText] = useState("");
  // "" means all languages. Deliberately not remembered between launches, so a
  // forgotten choice never hides results.
  const [language, setLanguage] = useState("");
  // Keyed by id but storing the full Book, not just the id: a book selected
  // in an earlier search no longer appears in `books` once the user searches
  // again, so resolving selections against the current results would lose it.
  const [selectedBooks, setSelectedBooks] = useState<Map<string, Book>>(
    new Map(),
  );
  const prefs = getPreferenceValues<Preferences>();
  const zlibPath = resolveZlibPath(prefs.zlibPath);
  const downloadDir = prefs.downloadDir || "~/Downloads";
  const execEnv = buildExecEnv(prefs.zlibDomain);
  const fileFormats = parseFileFormats(prefs.fileFormats);

  const { value: queue = [], setValue: setQueue } = useLocalStorage<
    QueueItem[]
  >(QUEUE_STORAGE_KEY, []);

  const { isLoading, data } = useExec(
    zlibPath,
    [
      "search",
      searchText,
      "--json",
      "--count",
      "30",
      ...fileFormatArgs(fileFormats),
      ...(language ? ["--language", language.toLowerCase()] : []),
    ],
    {
      execute: searchText.trim().length > 0,
      env: execEnv,
      parseOutput: ({ stdout, stderr, error, exitCode, signal, timedOut }) => {
        if (error || exitCode !== 0 || signal || timedOut) {
          throw new Error(
            stderr.trim() ||
              error?.message ||
              "Search failed. Check your zlib installation and login.",
          );
        }
        try {
          return JSON.parse(stdout) as SearchResult;
        } catch {
          return EMPTY_RESULT;
        }
      },
      keepPreviousData: true,
      failureToastOptions: { title: "Search failed" },
    },
  );

  // The CLI already filters by format; this also drops anything it lets
  // through, so excluded formats never show up.
  // The language check also hides the previous language's results while the
  // new search is still loading.
  const books = (data?.books ?? []).filter(
    (book) =>
      matchesFileFormats(book, fileFormats) && matchesLanguage(book, language),
  );
  const isQueued = (id: string) => queue.some((item) => item.id === id);

  async function handleDownload(book: Book) {
    await downloadWithToast(zlibPath, book, downloadDir, execEnv);
  }

  function toggleSelected(book: Book) {
    setSelectedBooks((prev) => {
      const next = new Map(prev);
      if (next.has(book.id)) next.delete(book.id);
      else next.set(book.id, book);
      return next;
    });
  }

  async function toggleQueued(book: Book) {
    if (isQueued(book.id)) {
      await setQueue(queue.filter((item) => item.id !== book.id));
      await showToast({ title: "Removed from queue", message: book.name });
    } else {
      const entry: QueueItem = {
        ...book,
        downloaded: false,
        queuedAt: Date.now(),
      };
      await setQueue([...queue, entry]);
      await showToast({ title: "Added to queue", message: book.name });
    }
  }

  async function handleDownloadSelected() {
    const selected = Array.from(selectedBooks.values());
    if (selected.length === 0) return;

    const results = await runBulkDownload(selected, {
      zlibPath,
      downloadDir,
      execEnv,
    });

    // Keep failed downloads selected (with their full data) so the user can
    // retry; clear the rest.
    const failed = new Map(
      results
        .filter((r) => !r.success)
        .map((r) => [r.book.id, r.book] as const),
    );
    setSelectedBooks(failed);
  }

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={
        fileFormats.length > 0
          ? `Search Z-Library (${fileFormats.join(", ").toUpperCase()} only)…`
          : "Search Z-Library…"
      }
      throttle
      searchBarAccessory={
        <List.Dropdown
          tooltip="Edition Language"
          value={language}
          onChange={setLanguage}
        >
          <List.Dropdown.Item title="All Languages" value="" />
          <List.Dropdown.Section>
            {LANGUAGES.map((name) => (
              <List.Dropdown.Item key={name} title={name} value={name} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {searchText.trim().length === 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search Z-Library"
          description="Type a title, author, or keyword to search."
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Downloads"
                icon={Icon.List}
                target={<Downloads />}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "j" },
                  Windows: { modifiers: ["ctrl"], key: "j" },
                }}
              />
            </ActionPanel>
          }
        />
      ) : (
        <>
          {books.map((book, i) => {
            const selected = selectedBooks.has(book.id);
            const queued = isQueued(book.id);
            return (
              <List.Item
                key={`${book.id}-${i}`}
                title={book.name}
                subtitle={book.authors?.join(", ") ?? ""}
                icon={
                  selected
                    ? { source: Icon.CheckCircle, tintColor: Color.Blue }
                    : Icon.Circle
                }
                accessories={[
                  queued
                    ? { icon: Icon.Bookmark, tooltip: "In download queue" }
                    : {},
                  ...bookLanguages(book).map((name) => ({ tag: name })),
                  book.extension ? { tag: book.extension } : {},
                  book.size ? { text: book.size } : {},
                  book.year ? { text: book.year } : {},
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action
                        title="Download"
                        icon={Icon.Download}
                        onAction={() => handleDownload(book)}
                      />
                      {book.url ? (
                        <Action.OpenInBrowser
                          url={book.url}
                          title="Open in Browser"
                        />
                      ) : null}
                      <Action.CopyToClipboard
                        title="Copy to Clipboard"
                        content={book.id}
                      />
                      <Action.Push
                        title="Show Downloads"
                        icon={Icon.List}
                        target={<Downloads />}
                        shortcut={{
                          macOS: { modifiers: ["cmd"], key: "j" },
                          Windows: { modifiers: ["ctrl"], key: "j" },
                        }}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Selection">
                      <Action
                        title={selected ? "Deselect" : "Select"}
                        icon={selected ? Icon.Circle : Icon.CheckCircle}
                        shortcut={{
                          macOS: { modifiers: ["cmd"], key: "s" },
                          Windows: { modifiers: ["ctrl"], key: "s" },
                        }}
                        onAction={() => toggleSelected(book)}
                      />
                      {selectedBooks.size > 0 ? (
                        <Action
                          title={`Download Selected (${selectedBooks.size})`}
                          icon={Icon.Tray}
                          shortcut={{
                            macOS: { modifiers: ["cmd", "shift"], key: "d" },
                            Windows: { modifiers: ["ctrl", "shift"], key: "d" },
                          }}
                          onAction={handleDownloadSelected}
                        />
                      ) : null}
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Download Queue">
                      <Action
                        title={queued ? "Remove from Queue" : "Add to Queue"}
                        icon={
                          queued
                            ? { source: Icon.Bookmark, tintColor: Color.Blue }
                            : Icon.Bookmark
                        }
                        shortcut={{
                          macOS: { modifiers: ["cmd"], key: "b" },
                          Windows: { modifiers: ["ctrl"], key: "b" },
                        }}
                        onAction={() => toggleQueued(book)}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
          {!isLoading ? (
            <List.Section
              title={
                books.length === 0
                  ? "No results in this list"
                  : "Not finding it?"
              }
            >
              <List.Item
                title={`Search "${searchText.trim()}" on the Z-Library website`}
                subtitle="Opens in your browser. Results can differ from this list."
                icon={Icon.Globe}
                actions={
                  <ActionPanel>
                    <Action.OpenInBrowser
                      title="Open Website Search"
                      url={websiteSearchUrl(
                        searchText,
                        prefs.zlibDomain,
                        data?.books?.[0]?.url,
                        fileFormats,
                        language,
                      )}
                    />
                    <Action.Push
                      title="Show Downloads"
                      icon={Icon.List}
                      target={<Downloads />}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "j" },
                        Windows: { modifiers: ["ctrl"], key: "j" },
                      }}
                    />
                  </ActionPanel>
                }
              />
            </List.Section>
          ) : null}
        </>
      )}
    </List>
  );
}
