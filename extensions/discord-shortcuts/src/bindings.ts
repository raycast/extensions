import { LocalStorage } from "@raycast/api";
import {
  Binding,
  BindingRecord,
  bindingPrefix,
  collectBindings,
  findBindingByNickname,
  normalizeBindingTarget,
  normalizeNickname,
  normalizeNote,
  normalizeStoredNickname,
  normalizeTag,
  parseBindingValue,
  parseImportPayload,
  serializeBindingValue,
  suggestNicknames,
} from "./bindings-logic";
import {
  buildLaunchTarget,
  detectExplicitTarget,
  DiscordTargetKind,
  LaunchTarget,
  resolveDirectTarget,
} from "./discord";

export type { Binding, DiscordTargetKind };
export {
  bindingSearchHaystack,
  exportBindingsJson,
  matchesBindingQuery,
  nicknameMaxLength,
  normalizeNickname,
  normalizeNote,
  normalizeStoredNickname,
  normalizeTag,
  noteMaxLength,
  parseImportPayload,
  suggestNicknames,
  tagMaxLength,
} from "./bindings-logic";

let bindingWriteQueue: Promise<void> = Promise.resolve();

function serializeBindingWrite<T>(operation: () => Promise<T>): Promise<T> {
  const run = bindingWriteQueue.then(operation, operation);
  bindingWriteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function readBindingRecord(nickname: string): Promise<BindingRecord | undefined> {
  const value = await LocalStorage.getItem(bindingPrefix + nickname);
  return parseBindingValue(value);
}

async function restoreBindingValue(key: string, previous: unknown): Promise<void> {
  if (previous === undefined) {
    await LocalStorage.removeItem(key);
    return;
  }
  if (typeof previous === "string" || typeof previous === "number" || typeof previous === "boolean") {
    await LocalStorage.setItem(key, previous);
  }
}

async function finishRename(oldKey: string, oldValue: string, newKey: string, newValue: string): Promise<void> {
  try {
    await LocalStorage.removeItem(oldKey);
  } catch (error) {
    // A failed request may have already removed the original. Only undo our own unchanged write.
    const warning = "Could not confirm the rename. Check both nicknames before retrying.";
    const stored = await LocalStorage.allItems().catch(() => undefined);
    if (!stored || stored[newKey] !== newValue) throw new Error(warning, { cause: error });
    if (stored[oldKey] === undefined) return;
    if (stored[oldKey] !== oldValue) throw new Error(warning, { cause: error });

    try {
      await LocalStorage.removeItem(newKey);
    } catch (rollbackError) {
      throw new Error(warning, { cause: rollbackError });
    }
    throw error;
  }
}

export async function readBindings(): Promise<Binding[]> {
  const items = await LocalStorage.allItems();
  return collectBindings(items as Record<string, unknown>);
}

export function upsertBinding(input: {
  nickname: string;
  kind: DiscordTargetKind;
  target: string;
  pinned?: boolean;
  tag?: string;
  note?: string;
  previousNickname?: string;
}): Promise<Binding> {
  return serializeBindingWrite(async () => {
    const nickname = normalizeNickname(input.nickname);
    const target = normalizeBindingTarget(input.kind, input.target);
    if (!nickname || !target) {
      throw new Error("Invalid nickname or target");
    }

    const previous = normalizeStoredNickname(input.previousNickname);
    const previousValue = previous ? await LocalStorage.getItem<string>(bindingPrefix + previous) : undefined;
    const existing = parseBindingValue(previousValue);
    if (input.previousNickname !== undefined && !existing) {
      throw new Error("The original nickname no longer exists. Refresh and try again.");
    }
    const key = bindingPrefix + nickname;
    if (previous !== nickname && (await LocalStorage.getItem(key)) !== undefined) {
      throw new Error("That nickname is already in use. Choose another nickname.");
    }

    const tag = input.tag !== undefined ? normalizeTag(input.tag) : existing?.tag;
    const note = input.note !== undefined ? normalizeNote(input.note) : existing?.note;

    const record: BindingRecord = {
      kind: input.kind,
      target,
      pinned: input.pinned ?? existing?.pinned ?? false,
      ...(tag ? { tag } : {}),
      ...(note ? { note } : {}),
    };

    const value = serializeBindingValue(record);
    await LocalStorage.setItem(key, value);
    if (previous && previous !== nickname && typeof previousValue === "string") {
      await finishRename(bindingPrefix + previous, previousValue, key, value);
    }

    return {
      nickname,
      kind: record.kind,
      target: record.target,
      pinned: record.pinned,
      ...(record.tag ? { tag: record.tag } : {}),
      ...(record.note ? { note: record.note } : {}),
    };
  });
}

export function importBindings(
  raw: string,
  options: { overwrite?: boolean } = {},
): Promise<{ added: number; updated: number; skipped: number }> {
  return serializeBindingWrite(async () => {
    const parsed = parseImportPayload(raw);
    if (!parsed) {
      throw new Error("Invalid shortcuts JSON format.");
    }

    const existing = new Map((await readBindings()).map((binding) => [binding.nickname, binding]));
    const planned: { key: string; previous: unknown; next: string; hasExisting: boolean }[] = [];
    let added = 0;
    let updated = 0;
    let skipped = parsed.skipped;

    for (const entry of parsed.entries) {
      const hasExisting = existing.has(entry.nickname);
      if (hasExisting && !options.overwrite) {
        skipped += 1;
        continue;
      }

      const key = bindingPrefix + entry.nickname;
      planned.push({
        key,
        previous: await LocalStorage.getItem(key),
        next: serializeBindingValue({
          kind: entry.kind,
          target: entry.target,
          pinned: entry.pinned,
          ...(entry.tag ? { tag: entry.tag } : {}),
          ...(entry.note ? { note: entry.note } : {}),
        }),
        hasExisting,
      });
    }

    const written: typeof planned = [];
    try {
      for (const item of planned) {
        await LocalStorage.setItem(item.key, item.next);
        written.push(item);
        if (item.hasExisting) updated += 1;
        else added += 1;
      }
    } catch (error) {
      const warning = "Could not confirm the import. Check your shortcuts before retrying.";
      try {
        for (const item of [...written].reverse()) {
          const current = await LocalStorage.getItem(item.key);
          if (current !== item.next) continue;
          await restoreBindingValue(item.key, item.previous);
        }
      } catch (rollbackError) {
        throw new Error(warning, { cause: rollbackError });
      }
      throw error;
    }

    return { added, updated, skipped };
  });
}

export function setBindingPinned(nickname: string, pinned: boolean): Promise<void> {
  return serializeBindingWrite(async () => {
    const key = normalizeStoredNickname(nickname);
    if (!key) return;
    const existing = await readBindingRecord(key);
    if (!existing) return;
    await LocalStorage.setItem(bindingPrefix + key, serializeBindingValue({ ...existing, pinned }));
  });
}

export function removeBinding(nickname: string): Promise<void> {
  return serializeBindingWrite(async () => {
    const key = normalizeStoredNickname(nickname);
    if (!key) return;
    await LocalStorage.removeItem(bindingPrefix + key);
  });
}

export function bindingToLaunchTarget(binding: Binding): LaunchTarget {
  return buildLaunchTarget(binding.kind, binding.target);
}

export async function resolveLaunchQueryWithSuggestions(
  query: string | undefined,
): Promise<{ target?: LaunchTarget; suggestions: string[] }> {
  const explicit = detectExplicitTarget(query);
  if (explicit) return { target: buildLaunchTarget(explicit.kind, explicit.target), suggestions: [] };

  const bindings = await readBindings();
  const binding = findBindingByNickname(bindings, query);
  if (binding) return { target: bindingToLaunchTarget(binding), suggestions: [] };

  const direct = resolveDirectTarget(query);
  if (direct) return { target: direct, suggestions: [] };

  return { suggestions: suggestNicknames(bindings, query) };
}

export async function resolveLaunchQuery(query: string | undefined): Promise<LaunchTarget | undefined> {
  return (await resolveLaunchQueryWithSuggestions(query)).target;
}
