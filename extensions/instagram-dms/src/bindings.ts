import { LocalStorage } from "@raycast/api";
import {
  Binding,
  BindingKind,
  BindingRecord,
  bindingPrefix,
  collectBindings,
  findBindingByNickname,
  normalizeBindingTarget,
  normalizeNickname,
  normalizeTag,
  parseBindingValue,
  serializeBindingValue,
} from "./bindings-logic";
import { dmUrl, LaunchTarget, resolveDirectTarget, threadUrl } from "./instagram";

export type { Binding, BindingKind };
export {
  bindingSearchHaystack,
  matchesBindingQuery,
  nicknameMaxLength,
  normalizeNickname,
  normalizeTag,
  tagMaxLength,
} from "./bindings-logic";

async function readBindingRecord(nickname: string): Promise<BindingRecord | undefined> {
  const value = await LocalStorage.getItem(bindingPrefix + nickname);
  return parseBindingValue(value);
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

export async function upsertBinding(input: {
  nickname: string;
  kind: BindingKind;
  target: string;
  pinned?: boolean;
  tag?: string;
  previousNickname?: string;
}): Promise<Binding> {
  const nickname = normalizeNickname(input.nickname);
  const target = normalizeBindingTarget(input.kind, input.target);
  if (!nickname || !target) {
    throw new Error("Invalid nickname or target");
  }

  const previous = normalizeNickname(input.previousNickname);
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

  const record: BindingRecord = {
    kind: input.kind,
    target,
    pinned: input.pinned ?? existing?.pinned ?? false,
    ...(tag ? { tag } : {}),
  };

  const value = serializeBindingValue(record);
  await LocalStorage.setItem(key, value);
  if (previous && previous !== nickname && previousValue) {
    await finishRename(bindingPrefix + previous, previousValue, key, value);
  }

  return {
    nickname,
    kind: record.kind,
    target: record.target,
    pinned: record.pinned,
    ...(record.tag ? { tag: record.tag } : {}),
  };
}

export async function setBindingPinned(nickname: string, pinned: boolean): Promise<void> {
  const key = normalizeNickname(nickname);
  if (!key) return;
  const existing = await readBindingRecord(key);
  if (!existing) return;
  await LocalStorage.setItem(bindingPrefix + key, serializeBindingValue({ ...existing, pinned }));
}

export async function removeBinding(nickname: string): Promise<void> {
  const key = normalizeNickname(nickname);
  if (!key) return;
  await LocalStorage.removeItem(bindingPrefix + key);
}

export function bindingToLaunchTarget(binding: Binding): LaunchTarget {
  if (binding.kind === "user") {
    return {
      kind: "user",
      username: binding.target,
      url: dmUrl(binding.target),
    };
  }
  return {
    kind: "group",
    threadId: binding.target,
    url: threadUrl(binding.target),
  };
}

export async function resolveLaunchQuery(query: string | undefined): Promise<LaunchTarget | undefined> {
  const bindings = await readBindings();
  const binding = findBindingByNickname(bindings, query);
  if (binding) return bindingToLaunchTarget(binding);
  return resolveDirectTarget(query);
}
