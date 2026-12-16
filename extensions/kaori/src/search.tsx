import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  Action,
  ActionPanel,
  Cache,
  Form,
  Icon,
  List,
  Toast,
  getPreferenceValues,
  showToast,
  useNavigation,
} from "@raycast/api";
import { setTimeout as delay } from "node:timers/promises";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { DEBOUNCE_MS, appendInboxEntry, fetchSearch, type InboxEntry } from "./client";

const cache = new Cache({ namespace: "kaori" });
// The Node runtime's locale can differ from the user's macOS preferences.
const deviceLocale = promisify(execFile)("/usr/bin/defaults", ["read", "-g", "AppleLocale"], { timeout: 150 })
  .then(({ stdout }) => new Intl.Locale(stdout.trim().split("@")[0]!.replaceAll("_", "-")).baseName)
  .catch(() => undefined);

function saveInbox(inboxPath: string | undefined, entry: InboxEntry): boolean {
  try {
    const file = appendInboxEntry(inboxPath, entry);
    void showToast({ style: Toast.Style.Success, title: "Saved to Kaori inbox", message: file });
    return true;
  } catch (err) {
    void showFailureToast(err, { title: "Could not save to inbox" });
    return false;
  }
}

function InboxForm({ initialQuery, inboxPath }: { initialQuery: string; inboxPath?: string }) {
  const { pop } = useNavigation();
  const handleSubmit = (entry: InboxEntry) => {
    if (saveInbox(inboxPath, entry)) pop();
  };

  return (
    <Form
      navigationTitle="Save Candidate to Inbox"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save to Inbox" icon={Icon.Tray} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="text" title="Kaomoji" placeholder="(=´ω`*=)♥ (optional)" />
      <Form.TextField
        id="query"
        title="Query or Mood"
        placeholder="Smiling through the pain"
        defaultValue={initialQuery}
      />
      <Form.TextField id="note" title="Note" placeholder="When would you use this face? (optional)" />
    </Form>
  );
}

export default function SearchKaomojiCommand() {
  const prefs = getPreferenceValues<Preferences.Search>();
  const baseUrl = prefs.apiUrl;
  const lang = prefs.lang ?? "auto";
  const { inboxPath } = prefs;

  const [searchText, setSearchText] = useState("");
  const abortable = useRef<AbortController | null>(null);
  // Only fetchSearch may cache results. It checks sensitive input, fallback mode and no-store.
  const { data, isLoading, error, revalidate } = usePromise(
    async (rawQuery: string, baseUrl: string | undefined, lang: string) => {
      const signal = abortable.current?.signal;
      if (rawQuery.trim()) await delay(DEBOUNCE_MS, undefined, { signal });
      const locale = await deviceLocale;
      signal?.throwIfAborted();
      const response = await fetchSearch({ baseUrl, rawQuery, lang, locale, cache, signal });
      return { rawQuery, response };
    },
    [searchText, baseUrl, lang],
    { abortable, failureToastOptions: { title: "Kaori search failed" } },
  );

  // Never paste or save the previous result while a different query is pending.
  const result = !isLoading && data?.rawQuery === searchText ? data.response : undefined;
  const { items = [], mode = "default", fromCache } = result ?? {};

  function quickSaveInbox(text?: string) {
    saveInbox(inboxPath, { query: searchText.trim() || "bookmark", text });
  }

  const addToInbox = (
    <Action.Push
      title="Add New Candidate to Inbox…"
      icon={Icon.Plus}
      shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
      target={<InboxForm initialQuery={searchText} inboxPath={inboxPath} />}
    />
  );
  const sectionTitle =
    mode === "default"
      ? "Curated"
      : mode === "lexical-fallback"
        ? "Lexical Fallback"
        : fromCache
          ? "Semantic (Cached 24h)"
          : "Semantic";

  function renderSection(title: string, rows: typeof items) {
    if (!rows.length) return null;
    return (
      <List.Section title={title} subtitle={String(rows.length)}>
        {rows.map((item) => (
          <List.Item
            key={item.id}
            title={item.text}
            subtitle={item.meme ?? item.tags.slice(0, 4).join(" · ")}
            accessories={[
              { tag: item.category_label ?? item.category, tooltip: item.caption || undefined },
              ...(typeof item.score === "number" && mode === "semantic" ? [{ text: item.score.toFixed(2) }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.Paste title="Paste Kaomoji" content={item.text} />
                <Action.CopyToClipboard
                  title="Copy Kaomoji"
                  content={item.text}
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                />
                <Action
                  title="Save Kaomoji to Inbox"
                  icon={Icon.Tray}
                  shortcut={{ modifiers: ["cmd"], key: "i" }}
                  onAction={() => quickSaveInbox(item.text)}
                />
                {addToInbox}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    );
  }

  const recent = result?.query === "" ? items.filter((item) => item.meme) : [];
  const remaining = recent.length ? items.filter((item) => !item.meme) : items;

  return (
    <List
      filtering={false}
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Describe a mood or situation… (awkward silence, 고마워, あざす)"
    >
      {renderSection("Recently Added Memes", recent)}
      {renderSection(sectionTitle, remaining)}
      <List.EmptyView
        title={isLoading ? "Searching…" : error ? "Search unavailable" : "No matching kaomoji"}
        description={
          isLoading
            ? undefined
            : error
              ? "Check your connection and the API Base URL in preferences."
              : searchText.trim()
                ? `Press ⌘I to log "${searchText.trim()}" to the inbox`
                : "Type any mood, slang, or situation"
        }
        actions={
          isLoading ? undefined : (
            <ActionPanel>
              {error ? <Action title="Retry Search" icon={Icon.ArrowClockwise} onAction={() => revalidate()} /> : null}
              {searchText.trim() ? (
                <Action
                  title="Save Query to Inbox"
                  icon={Icon.Tray}
                  shortcut={{ modifiers: ["cmd"], key: "i" }}
                  onAction={() => quickSaveInbox()}
                />
              ) : null}
              {addToInbox}
            </ActionPanel>
          )
        }
      />
    </List>
  );
}
