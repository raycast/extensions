import {
  ActionPanel,
  Action,
  Color,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  Toast,
  showToast,
} from '@raycast/api';
import { useCachedPromise, useCachedState, usePromise } from '@raycast/utils';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  DOC_GROUPS,
  DOC_KINDS,
  DOCS_URL,
  DocArea,
  DocKind,
  DocPage,
  DocRow,
  areaTitle,
  distinctRows,
  docAreas,
  docPage,
  fetchDocMarkdown,
  fetchDocsIndex,
  isAreaOverview,
  parseBookmarks,
  previewMarkdown,
  queryNamesArea,
  sectionsByArea,
} from './utils/docs';
import { isStale, readCorpus, refreshCorpus } from './utils/docs-body';
import {
  BodyCorpus,
  BodyIndex,
  buildBodyIndex,
  hitUrl,
  markdownFromAnchor,
  searchDocs,
} from './utils/docs-search';
import { withUtm, withUtmLinks } from './utils/utm';
import { OpenOnNetlify } from './components/actions';

const BOOKMARKS_KEY = 'docs.bookmarks.v2';
const LEGACY_PREFIX = 'docs.bookmark.v1.';
const ALL_GROUPS = 'all';

const GROUP_ICONS: Record<string, Icon> = {
  Start: Icon.Rocket,
  Build: Icon.Hammer,
  Deploy: Icon.Upload,
  Manage: Icon.Gear,
  Extend: Icon.Plug,
  'API & CLI': Icon.Terminal,
  Resources: Icon.Book,
};

const KIND_STYLES: Record<DocKind, { icon: Icon; color: Color }> = {
  Overview: { icon: Icon.Book, color: Color.Blue },
  'Get Started': { icon: Icon.Play, color: Color.Green },
  Guide: { icon: Icon.Document, color: Color.SecondaryText },
  'Framework Guide': { icon: Icon.Layers, color: Color.Purple },
  Configuration: { icon: Icon.Gear, color: Color.Orange },
  API: { icon: Icon.Code, color: Color.Magenta },
  'Local Development': { icon: Icon.Monitor, color: Color.Green },
  Logs: { icon: Icon.Terminal, color: Color.SecondaryText },
  Limits: { icon: Icon.Gauge, color: Color.Yellow },
  'Usage & Billing': { icon: Icon.Coins, color: Color.Yellow },
  Troubleshooting: { icon: Icon.Bug, color: Color.Red },
};

const TOGGLE_PREVIEW = Keyboard.Shortcut.Common.ToggleQuickLook;

async function loadBookmarks(): Promise<DocPage[]> {
  const items = await LocalStorage.allItems<Record<string, string>>();
  const saved = parseBookmarks(items[BOOKMARKS_KEY]);
  const legacyKeys = Object.keys(items).filter((k) =>
    k.startsWith(LEGACY_PREFIX),
  );
  if (legacyKeys.length === 0) return saved;

  for (const key of legacyKeys) {
    const hit = JSON.parse(items[key]) as {
      url: string;
      hierarchy: Record<string, string | undefined>;
    };
    const { lvl1, lvl2, lvl3, lvl4 } = hit.hierarchy;
    const urlWithAnchor = hit.url;
    if (!saved.some((b) => b.url === urlWithAnchor)) {
      saved.push(
        docPage({
          url: urlWithAnchor,
          title: lvl4 || lvl3 || lvl2 || lvl1 || urlWithAnchor,
        }),
      );
    }
  }
  await LocalStorage.setItem(BOOKMARKS_KEY, JSON.stringify(saved));
  await Promise.all(legacyKeys.map((k) => LocalStorage.removeItem(k)));
  return saved;
}

function useBookmarks() {
  const {
    data: bookmarks = [],
    mutate,
    revalidate,
  } = usePromise(loadBookmarks);
  return {
    bookmarks,
    revalidate,
    isBookmarked: (page: DocPage) => bookmarks.some((b) => b.url === page.url),
    async toggle(page: DocPage) {
      const next = bookmarks.some((b) => b.url === page.url)
        ? bookmarks.filter((b) => b.url !== page.url)
        : [...bookmarks, page];
      await mutate(LocalStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next)), {
        optimisticUpdate: () => next,
      });
    },
  };
}
type Bookmarks = ReturnType<typeof useBookmarks>;

/** Starts at the matched section when the URL has its anchor. */
async function loadPreview(url: string): Promise<string | null> {
  const markdown = await fetchDocMarkdown(url);
  if (markdown === undefined) return null;
  return previewMarkdown(
    markdownFromAnchor(markdown, new URL(url).hash.slice(1)),
    url,
  );
}

function usePreview() {
  const [isShowingDetail, setShowingDetail] = useCachedState(
    'docs.showPreview',
    true,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const url = selectedId?.startsWith('https://') ? selectedId : undefined;
  const preview = useCachedPromise(loadPreview, [url ?? ''], {
    execute: isShowingDetail && url !== undefined,
    onError: () => undefined,
  });
  return {
    isShowingDetail,
    toggle: () => setShowingDetail((v) => !v),
    onSelectionChange: setSelectedId,
    previewOf: (itemUrl: string): Preview | undefined =>
      itemUrl === url
        ? {
            isLoading: preview.isLoading,
            markdown: preview.data,
            failed: preview.error !== undefined,
          }
        : undefined,
  };
}
type PreviewState = ReturnType<typeof usePreview>;
type Preview = {
  isLoading: boolean;
  markdown?: string | null;
  failed: boolean;
};

/**
 * Every page's text, from the cache at once. Fetched when missing or a day old, once the docs index
 * is fresh; the first time, a toast shows progress while title results stand in.
 */
function useBodyIndex(freshPages: DocPage[] | undefined) {
  const [index, setIndex] = useState<BodyIndex>();
  const [indexing, setIndexing] = useState(false);
  const corpus = useRef<BodyCorpus | undefined>(undefined);
  const started = useRef(false);

  useEffect(() => {
    corpus.current = readCorpus();
    if (corpus.current) setIndex(buildBodyIndex(corpus.current));
  }, []);

  useEffect(() => {
    const previous = corpus.current;
    if (!freshPages?.length || started.current) return;
    if (previous && !isStale(previous)) return;
    started.current = true;
    (async () => {
      const toast = previous
        ? undefined
        : await showToast({
            style: Toast.Style.Animated,
            title: 'Indexing docs text',
          });
      setIndexing(!previous);
      const { corpus: next, changed } = await refreshCorpus(
        freshPages,
        previous,
        toast &&
          ((done, total) => (toast.message = `${done} of ${total} pages`)),
      );
      if (changed) setIndex(buildBodyIndex(next));
      await toast?.hide();
    })()
      .catch(() => undefined)
      .finally(() => setIndexing(false));
  }, [freshPages]);

  return { index, indexing };
}

export default function Command() {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(ALL_GROUPS);
  const {
    data: index = [],
    isLoading,
    error,
    revalidate: reloadIndex,
  } = useCachedPromise(fetchDocsIndex, [], {
    keepPreviousData: true,
    failureToastOptions: { title: 'Could not load the Netlify docs index' },
  });
  const body = useBodyIndex(isLoading || error ? undefined : index);
  const bookmarks = useBookmarks();
  const preview = usePreview();

  const inGroup = (page: DocPage) =>
    group === ALL_GROUPS || page.group === group;
  const pages = useMemo(() => index.filter(inGroup), [index, group]);
  const areas = useMemo(() => docAreas(pages), [pages]);
  const areaByTitle = useMemo(
    () => new Map(areas.map((a) => [a.title, a])),
    [areas],
  );
  const sections = useMemo(
    () => sectionsByArea(searchDocs(pages, query, 50, body.index)),
    [pages, query, body.index],
  );
  const namedAreas = query
    ? areas.filter((a) => a.area && queryNamesArea(a.area, query))
    : [];
  const savedHere = useMemo(
    () =>
      distinctRows(
        bookmarks.bookmarks
          .filter(inGroup)
          .sort((a, b) => a.title.localeCompare(b.title)),
        (p) => [areaTitle(p), p.breadcrumb].filter(Boolean).join(' › '),
      ),
    [bookmarks.bookmarks, group],
  );

  const row = (r: DocRow) => (
    <DocListItem
      key={r.page.url}
      row={r}
      bookmarks={bookmarks}
      preview={preview}
      area={areaByTitle.get(areaTitle(r.page))}
    />
  );
  const areaItem = (area: DocArea) => (
    <AreaListItem
      key={area.title}
      area={area}
      bookmarks={bookmarks}
      preview={preview}
    />
  );

  return (
    <List
      isLoading={isLoading || body.indexing}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search docs.netlify.com..."
      isShowingDetail={preview.isShowingDetail}
      onSelectionChange={preview.onSelectionChange}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Search part of the docs"
          storeValue
          onChange={setGroup}
        >
          <List.Dropdown.Item
            title="All docs"
            value={ALL_GROUPS}
            icon={Icon.Book}
          />
          <List.Dropdown.Section>
            {DOC_GROUPS.map((g) => (
              <List.Dropdown.Item
                key={g}
                title={g}
                value={g}
                icon={GROUP_ICONS[g]}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
      throttle
    >
      <EmptyView
        query={query}
        loading={isLoading && index.length === 0}
        indexing={body.indexing}
        failed={error !== undefined && index.length === 0}
        retry={reloadIndex}
      />
      {!query && savedHere.length > 0 && (
        <List.Section title="Bookmarks">{savedHere.map(row)}</List.Section>
      )}
      {!query && areas.length > 0 && (
        <List.Section
          title="Browse"
          subtitle={`${areas.length} areas · ${pages.length} pages`}
        >
          {areas.map(areaItem)}
        </List.Section>
      )}
      {namedAreas.length > 0 && (
        <List.Section title="Areas">{namedAreas.map(areaItem)}</List.Section>
      )}
      {query &&
        sections.map((s) => (
          <List.Section key={s.title} title={s.title}>
            {s.rows.map(row)}
          </List.Section>
        ))}
    </List>
  );
}

function EmptyView({
  query,
  loading,
  indexing,
  failed,
  retry,
}: {
  query: string;
  loading: boolean;
  indexing: boolean;
  failed: boolean;
  retry: () => void;
}) {
  const openDocs = <OpenOnNetlify title="Open Netlify Docs" url={DOCS_URL} />;
  if (failed)
    return (
      <List.EmptyView
        icon={Icon.WifiDisabled}
        title="Couldn't load the docs index"
        description="Press ↵ to try again, or ⌘↵ to open docs.netlify.com"
        actions={
          <ActionPanel>
            <Action
              title="Try Again"
              icon={Icon.ArrowClockwise}
              onAction={retry}
            />
            {openDocs}
          </ActionPanel>
        }
      />
    );
  if (loading)
    return (
      <List.EmptyView
        icon={Icon.Book}
        title="Loading the docs index…"
        description="Every page on docs.netlify.com, ready to search in a moment"
      />
    );
  if (query && indexing)
    return (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No titles match yet"
        description="Still reading the text of every page, results update when it's done"
        actions={<ActionPanel>{openDocs}</ActionPanel>}
      />
    );
  return query ? (
    <List.EmptyView
      icon={Icon.MagnifyingGlass}
      title="No matching docs"
      description="Press ↵ to open docs.netlify.com"
      actions={<ActionPanel>{openDocs}</ActionPanel>}
    />
  ) : (
    <List.EmptyView
      icon={Icon.Book}
      title="Search Netlify Docs"
      description="Start typing to search every page on docs.netlify.com"
    />
  );
}

function AreaListItem({
  area,
  bookmarks,
  preview,
}: {
  area: DocArea;
  bookmarks: Bookmarks;
  preview: PreviewState;
}) {
  const count = `${area.pages.length} ${area.pages.length === 1 ? 'page' : 'pages'}`;
  const overview = area.pages.find(isAreaOverview);
  return (
    <List.Item
      id={`area:${area.title}`}
      icon={{ value: GROUP_ICONS[area.group], tooltip: area.group }}
      title={area.area ?? `More in ${area.group}`}
      subtitle={area.area ? area.group : undefined}
      accessories={preview.isShowingDetail ? undefined : [{ text: count }]}
      detail={
        <List.Item.Detail
          markdown={[
            `# ${area.title}`,
            overview?.description,
            area.pages
              .map((p) => `- [${p.title}](${withUtm(p.url)}) · ${p.kind}`)
              .join('\n'),
          ]
            .filter(Boolean)
            .join('\n\n')}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                title="Group"
                text={area.group}
                icon={GROUP_ICONS[area.group]}
              />
              <List.Item.Detail.Metadata.Label title="Pages" text={count} />
            </List.Item.Detail.Metadata>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Browse Pages"
            icon={Icon.List}
            target={<AreaPages area={area} />}
            onPop={bookmarks.revalidate}
          />
          {overview && (
            <OpenOnNetlify title="Open Overview" url={overview.url} />
          )}
          <Action
            title={preview.isShowingDetail ? 'Hide Preview' : 'Show Preview'}
            icon={Icon.AppWindowSidebarRight}
            shortcut={TOGGLE_PREVIEW}
            onAction={preview.toggle}
          />
        </ActionPanel>
      }
    />
  );
}

function AreaPages({ area }: { area: DocArea }) {
  const bookmarks = useBookmarks();
  const preview = usePreview();
  const byKind = DOC_KINDS.map((kind) => ({
    kind,
    rows: distinctRows(
      area.pages.filter((p) => p.kind === kind),
      (p) => p.breadcrumb || p.description || '',
    ),
  })).filter((s) => s.rows.length > 0);
  return (
    <List
      navigationTitle={area.title}
      searchBarPlaceholder={`Filter ${area.area ?? area.group} pages...`}
      isShowingDetail={preview.isShowingDetail}
      onSelectionChange={preview.onSelectionChange}
    >
      {byKind.map((s) => (
        <List.Section key={s.kind} title={s.kind}>
          {s.rows.map((r) => (
            <DocListItem
              key={r.page.url}
              row={r}
              bookmarks={bookmarks}
              preview={preview}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

function DocListItem({
  row,
  bookmarks,
  preview,
  area,
}: {
  row: DocRow;
  bookmarks: Bookmarks;
  preview: PreviewState;
  area?: DocArea;
}) {
  const { page, subtitle, disambiguated } = row;
  const url = hitUrl(row);
  const isBookmarked = bookmarks.isBookmarked(page);
  const kind = KIND_STYLES[page.kind];
  const accessories: List.Item.Accessory[] = [];
  if (isBookmarked)
    accessories.push({
      icon: { source: Icon.Bookmark, tintColor: Color.Red },
      tooltip: 'Bookmarked (⌘B)',
    });
  // Raycast advises no accessories beside the preview pane, which shows the kind instead.
  if (!preview.isShowingDetail && area)
    accessories.push({ tag: { value: page.kind, color: kind.color } });
  return (
    <List.Item
      id={url}
      icon={{ value: kind.icon, tooltip: page.kind }}
      title={page.title}
      subtitle={
        preview.isShowingDetail && !disambiguated ? undefined : subtitle
      }
      keywords={[page.kind, page.area ?? page.group]}
      accessories={accessories}
      detail={<DocDetail page={page} preview={preview.previewOf(url)} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <OpenOnNetlify title="Open Docs" url={url} />
            <Action
              title={preview.isShowingDetail ? 'Hide Preview' : 'Show Preview'}
              icon={Icon.AppWindowSidebarRight}
              shortcut={TOGGLE_PREVIEW}
              onAction={preview.toggle}
            />
            {area && area.pages.length > 1 && (
              <Action.Push
                title={`Browse ${area.area ?? area.group}`}
                icon={GROUP_ICONS[area.group]}
                shortcut={{ key: 'a', modifiers: ['cmd', 'shift'] }}
                target={<AreaPages area={area} />}
                onPop={bookmarks.revalidate}
              />
            )}
            <Action.CopyToClipboard
              title="Copy URL"
              content={url}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
          <Action
            icon={Icon.Bookmark}
            shortcut={{ key: 'b', modifiers: ['cmd'] }}
            title={isBookmarked ? 'Remove Bookmark' : 'Add Bookmark'}
            onAction={() => bookmarks.toggle(page)}
          />
        </ActionPanel>
      }
    />
  );
}

function DocDetail({ page, preview }: { page: DocPage; preview?: Preview }) {
  const body = preview?.markdown
    ? preview.markdown
    : [
        page.description,
        preview?.failed &&
          "_Couldn't load a preview of this page. Press ↵ to read it on docs.netlify.com._",
      ]
        .filter(Boolean)
        .join('\n\n');
  return (
    <List.Item.Detail
      isLoading={preview?.isLoading}
      markdown={withUtmLinks(`# ${page.title}\n\n${body}`)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label
            title="Group"
            text={page.group}
            icon={GROUP_ICONS[page.group]}
          />
          {page.area && (
            <List.Item.Detail.Metadata.Label title="Area" text={page.area} />
          )}
          <List.Item.Detail.Metadata.TagList title="Kind">
            <List.Item.Detail.Metadata.TagList.Item
              text={page.kind}
              color={KIND_STYLES[page.kind].color}
            />
          </List.Item.Detail.Metadata.TagList>
          <List.Item.Detail.Metadata.Label
            title="Path"
            text={new URL(page.url).pathname}
          />
          <List.Item.Detail.Metadata.Link
            title="Link"
            text="Open on docs.netlify.com"
            target={withUtm(page.url)}
          />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
