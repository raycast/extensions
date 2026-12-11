import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from '@raycast/api';
import { showFailureToast, useCachedState } from '@raycast/utils';
import { useMemo } from 'react';
import { MergePicker } from './tags/merge-picker';
import { TagForm } from './tags/tag-form';
import { openAutomationSettings, READ_ERROR_HINT, READ_ERROR_TITLE, useTags } from './tags/use-tags';
import { deleteTagTree, fetchTags } from './tags/api';
import {
  countItemsWithAny,
  countViaDescendants,
  descendantIds,
  filterRows,
  pathOf,
  plural,
  sortRows,
  withAncestors,
  type Filter,
  type Sort,
  type TagRow,
} from './tags/model';

const FILTER_TITLES: Record<Filter, string> = {
  all: 'All',
  used: 'Used',
  unused: 'Unused',
  root: 'Root Level',
  leaf: 'No Children',
};

const SORTS: { value: Sort; title: string }[] = [
  { value: 'name', title: 'Name' },
  { value: 'things', title: 'Things Order' },
  { value: 'usage', title: 'Usage' },
];

export default function Command() {
  return <TagList />;
}

// The whole list, or with `scopeId` only that tag's descendants (Show Child Tags).
// Each instance fetches through useTags (one shared cache), so a change in a pushed list shows up in the root one too.
function TagList({ scopeId }: { scopeId?: string }) {
  const [filter, setFilter] = useCachedState<Filter>('filter', 'all');
  const [sort, setSort] = useCachedState<Sort>('sort', 'name');
  const { data, isLoading, error, revalidate } = useTags();
  const { pop } = useNavigation();

  const tags = data?.tags ?? [];
  const all = withAncestors(tags);
  const via = useMemo(() => countViaDescendants(data?.tags ?? [], data?.items ?? []), [data?.tags, data?.items]);
  const scope = scopeId ? all.find((t) => t.id === scopeId) : undefined;
  const inScope = scopeId ? descendantIds(tags, scopeId) : undefined;
  const scoped = all.filter((r) => !inScope || inScope.has(r.id));
  const rows = sortRows(filterRows(scoped, filter, via, scopeId ?? null), sort, via);
  const countFor = (f: Filter) => filterRows(scoped, f, via, scopeId ?? null).length;

  // Inside Show Child Tags: ⌘← mirrors ⌘→ and goes back to the list it was opened from (Esc does too).
  const backAction = scopeId && (
    <Action
      title={!scope ? 'Back' : scope.parentId ? 'Back to Parent Tag' : 'Back to All Tags'}
      icon={Icon.ChevronLeft}
      shortcut={{ modifiers: ['cmd'], key: 'arrowLeft' }}
      onAction={pop}
    />
  );
  const createAction = (!scopeId || scope) && (
    <Action.Push
      title={scope ? 'Create Child Tag' : 'Create Tag'}
      icon={Icon.Plus}
      target={<TagForm tags={tags} parentId={scope?.id} popOnSave onSaved={revalidate} />}
    />
  );

  async function remove(row: TagRow) {
    // Re-read first: the list may predate a child just created, and Things deletes the live subtree.
    let fresh;
    try {
      fresh = await fetchTags();
    } catch (error) {
      await showFailureToast(error, { title: READ_ERROR_TITLE });
      return; // Don't confirm from stale data.
    }
    const subtree = withAncestors(fresh.tags).filter(
      (t) => t.id === row.id || descendantIds(fresh.tags, row.id).has(t.id),
    );
    if (!subtree.length) return revalidate(); // Deleted elsewhere since the list loaded.
    const affected = countItemsWithAny(fresh.items, new Set(subtree.map((t) => t.name)));
    const others = subtree.filter((t) => t.id !== row.id).map((t) => pathOf(t).join(' > '));
    const message = others.length
      ? `Also deletes ${plural(others.length, 'child tag')}:\n${others.join('\n')}\n\nThese tags will be removed from ${plural(affected, 'item')}.`
      : `It will be removed from ${plural(affected, 'item')}.`;
    const confirmed = await confirmAlert({
      title: others.length ? `Delete "${row.name}" and its child tags?` : `Delete "${row.name}"?`,
      message,
      icon: Icon.Trash,
      primaryAction: { title: 'Delete', style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    const toast = await showToast({ style: Toast.Style.Animated, title: 'Deleting tag' });
    try {
      await deleteTagTree(row.id);
      toast.style = Toast.Style.Success;
      toast.title = `Deleted "${row.name}"`;
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't delete tag" });
    }
    revalidate();
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={scope ? pathOf(scope).join(' > ') : undefined}
      searchBarPlaceholder={scope ? `Search tags in ${scope.name}` : 'Search tags'}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" value={filter} onChange={(v) => setFilter(v as Filter)}>
          <List.Dropdown.Item title={`${FILTER_TITLES.all} (${countFor('all')})`} value="all" />
          <List.Dropdown.Section title="Usage">
            <List.Dropdown.Item title={`${FILTER_TITLES.used} (${countFor('used')})`} value="used" />
            <List.Dropdown.Item title={`${FILTER_TITLES.unused} (${countFor('unused')})`} value="unused" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Structure">
            <List.Dropdown.Item title={`${FILTER_TITLES.root} (${countFor('root')})`} value="root" />
            <List.Dropdown.Item title={`${FILTER_TITLES.leaf} (${countFor('leaf')})`} value="leaf" />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={READ_ERROR_TITLE}
          description={READ_ERROR_HINT}
          actions={
            <ActionPanel>
              <Action title="Open Automation Settings" icon={Icon.Gear} onAction={openAutomationSettings} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Tag}
          title={tags.length ? 'No matching tags' : 'No tags in Things'}
          description={
            tags.length && filter !== 'all'
              ? `The ${FILTER_TITLES[filter]} filter is on.`
              : tags.length
                ? undefined
                : createAction
                  ? 'Create one here.'
                  : undefined
          }
          actions={
            <ActionPanel>
              {createAction}
              {backAction}
            </ActionPanel>
          }
        />
      )}
      {rows.map((row) => (
        <List.Item
          key={row.id}
          icon={Icon.Tag}
          title={row.name}
          subtitle={row.ancestors.join(' > ')}
          keywords={row.ancestors}
          accessories={[
            ...(row.childCount
              ? [
                  { icon: Icon.Tag, text: plural(row.childCount, 'child tag'), tooltip: 'Child tags' },
                  {
                    icon: Icon.CheckCircle,
                    text: plural(row.count, 'direct item'),
                    tooltip: `Tagged "${row.name}" itself`,
                  },
                  {
                    icon: Icon.CheckCircle,
                    text: `${plural(via.get(row.id) ?? 0, 'item')} via child tags`,
                    tooltip: 'Tagged with any child tag, at any depth; each item counted once',
                  },
                ]
              : [
                  {
                    icon: Icon.CheckCircle,
                    text: plural(row.count, 'item'),
                    tooltip: `Used by ${plural(row.count, 'item')}`,
                  },
                ]),
          ]}
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action.Push
                  title="Edit Tag"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<TagForm tags={tags} tag={row} onSaved={revalidate} />}
                />
                <Action.Open title="Open in Things" target={`things:///show?id=${row.id}`} icon={Icon.AppWindow} />
                {createAction}
                <Action.Push
                  title="Show Child Tags"
                  icon={Icon.ChevronRight}
                  shortcut={{ modifiers: ['cmd'], key: 'arrowRight' }}
                  target={<TagList scopeId={row.id} />}
                />
                {backAction}
              </ActionPanel.Section>
              <ActionPanel.Section>
                <ActionPanel.Submenu
                  title="Sort by…"
                  icon={Icon.ArrowUp}
                  shortcut={{ modifiers: ['opt', 'cmd'], key: 's' }}
                >
                  {SORTS.map((s) => (
                    <Action
                      key={s.value}
                      title={s.title}
                      icon={s.value === sort ? Icon.Checkmark : Icon.Circle}
                      onAction={() => setSort(s.value)}
                    />
                  ))}
                </ActionPanel.Submenu>
                <Action
                  title="Refresh"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action.Push
                  title="Merge into…"
                  icon={Icon.Shuffle}
                  shortcut={{ modifiers: ['cmd', 'shift'], key: 'm' }}
                  target={<MergePicker source={row} tags={tags} onMerged={revalidate} />}
                />
                <Action
                  title="Delete Tag"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(row)}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
