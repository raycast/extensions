import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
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
} from '@raycast/api';
import { useEffect, useState } from 'react';
import { DEBOUNCE_MS, appendInboxEntry, fetchSearch, type InboxEntry, type SearchPayload } from './client';

const cache = new Cache({ namespace: 'kaori' });
// The Node runtime's locale can differ from the user's macOS preferences.
const deviceLocale = promisify(execFile)('/usr/bin/defaults', ['read', '-g', 'AppleLocale'], { timeout: 150 })
  .then(({ stdout }) => new Intl.Locale(stdout.trim().split('@')[0]!.replaceAll('_', '-')).baseName)
  .catch(() => undefined);

function saveInbox(inboxPath: string | undefined, entry: InboxEntry): boolean {
  try {
    const file = appendInboxEntry(inboxPath, entry);
    void showToast({ style: Toast.Style.Success, title: 'Saved to Kaori inbox', message: file });
    return true;
  } catch (err) {
    void showToast({
      style: Toast.Style.Failure,
      title: 'Could not save to inbox',
      message: err instanceof Error ? err.message : String(err),
    });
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
  const lang = prefs.lang ?? 'auto';
  const { inboxPath } = prefs;

  const [searchText, setSearchText] = useState('');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<SearchPayload | null>();
  const { items = [], mode = 'default', fromCache } = result ?? {};
  const isLoading = result === undefined;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Prevent saving a face from the previous response under a new query.
    setResult(undefined);
    const timer = setTimeout(
      async () => {
        try {
          const locale = await deviceLocale;
          if (signal.aborted) return;
          const response = await fetchSearch({ baseUrl, rawQuery: searchText, lang, locale, cache, signal });
          if (!signal.aborted) setResult(response);
        } catch (err) {
          if (!signal.aborted) {
            setResult(null);
            void showToast({
              style: Toast.Style.Failure,
              title: 'Kaori search failed',
              message: err instanceof Error ? err.message : String(err),
            });
          }
        }
      },
      searchText.trim() ? DEBOUNCE_MS : 0,
    );

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [baseUrl, lang, searchText, retry]);

  function quickSaveInbox(text?: string) {
    saveInbox(inboxPath, { query: searchText.trim() || 'bookmark', text });
  }

  const addToInbox = (
    <Action.Push
      title="Add New Candidate to Inbox…"
      icon={Icon.Plus}
      shortcut={{ modifiers: ['cmd', 'shift'], key: 'i' }}
      target={<InboxForm initialQuery={searchText} inboxPath={inboxPath} />}
    />
  );
  const sectionTitle =
    mode === 'default'
      ? 'Curated'
      : mode === 'lexical-fallback'
        ? 'Lexical Fallback'
        : fromCache
          ? 'Semantic (Cached 24h)'
          : 'Semantic';

  return (
    <List
      filtering={false}
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Describe a mood or situation… (awkward silence, 고마워, あざす)"
    >
      <List.Section title={sectionTitle} subtitle={`${items.length}`}>
        {items.map((item) => (
          <List.Item
            key={item.id}
            title={item.text}
            subtitle={item.tags.slice(0, 4).join(' · ')}
            accessories={[
              { tag: item.category_label ?? item.category, tooltip: item.caption || undefined },
              ...(typeof item.score === 'number' && mode === 'semantic' ? [{ text: item.score.toFixed(2) }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.Paste title="Paste Kaomoji" content={item.text} />
                <Action.CopyToClipboard
                  title="Copy Kaomoji"
                  content={item.text}
                  shortcut={{ modifiers: ['cmd'], key: 'c' }}
                />
                <Action
                  title="Save Kaomoji to Inbox"
                  icon={Icon.Tray}
                  shortcut={{ modifiers: ['cmd'], key: 'i' }}
                  onAction={() => quickSaveInbox(item.text)}
                />
                {addToInbox}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.EmptyView
        title={isLoading ? 'Searching…' : result === null ? 'Search unavailable' : 'No matching kaomoji'}
        description={
          isLoading
            ? undefined
            : result === null
              ? 'Check your connection and the API Base URL in preferences.'
              : searchText.trim()
                ? `Press ⌘I to log "${searchText.trim()}" to the inbox`
                : 'Type any mood, slang, or situation'
        }
        actions={
          isLoading ? undefined : (
            <ActionPanel>
              {result === null ? (
                <Action title="Retry Search" icon={Icon.ArrowClockwise} onAction={() => setRetry((n) => n + 1)} />
              ) : null}
              {searchText.trim() ? (
                <Action
                  title="Save Query to Inbox"
                  icon={Icon.Tray}
                  shortcut={{ modifiers: ['cmd'], key: 'i' }}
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
