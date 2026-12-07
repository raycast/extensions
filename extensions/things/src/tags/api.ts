import { getPreferenceValues } from '@raycast/api';
import { executeJxa } from '../api-jxa';
import { buildScript, type Command } from './jxa';
import { countUsage, itemTagLists, type Tag } from './model';

type RawSnapshot = {
  tags: { ids: string[]; names: string[]; parentIds: (string | null)[] };
  items: { ids: string[]; tagNames: string[] }[];
};

async function jxa<T>(cmd: Command, operation: string): Promise<T> {
  const { thingsAppIdentifier } = getPreferenceValues<Preferences>();
  return executeJxa(buildScript(cmd, thingsAppIdentifier), operation);
}

export type Snapshot = { tags: Tag[]; items: string[][] };

export async function fetchTags(): Promise<Snapshot> {
  const raw = await jxa<RawSnapshot>({ op: 'fetch' }, 'Fetch tags');
  const items = itemTagLists(raw.items);
  const counts = countUsage(items);
  const { ids, names, parentIds } = raw.tags;
  const tags = ids.map((id, order) => ({
    id,
    name: names[order],
    parentId: parentIds[order] ?? null,
    count: counts.get(names[order]) ?? 0,
    order,
  }));
  return { tags, items };
}

export const createTag = (name: string, parentId: string | null) =>
  jxa<string>({ op: 'create', name, parentId }, 'Create tag');

export const updateTag = (id: string, name: string, parentId: string | null) =>
  jxa<void>({ op: 'update', id, name, parentId }, 'Update tag');

export const deleteTagTree = (id: string) => jxa<void>({ op: 'delete', id }, 'Delete tag');

export const mergeTag = (sourceId: string, targetId: string) =>
  jxa<void>({ op: 'merge', sourceId, targetId }, 'Merge tags');
