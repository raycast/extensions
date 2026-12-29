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
import {
  dmUrl,
  LaunchTarget,
  resolveDirectTarget,
  threadUrl,
} from "./instagram";

export type { Binding, BindingKind };
export {
  bindingSearchHaystack,
  matchesBindingQuery,
  nicknameMaxLength,
  normalizeNickname,
  normalizeTag,
  tagMaxLength,
} from "./bindings-logic";

async function readBindingRecord(
  nickname: string,
): Promise<BindingRecord | undefined> {
  const value = await LocalStorage.getItem(bindingPrefix + nickname);
  return parseBindingValue(value);
}

async function writeBindingRecord(
  nickname: string,
  record: BindingRecord,
): Promise<void> {
  await LocalStorage.setItem(
    bindingPrefix + nickname,
    serializeBindingValue(record),
  );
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
  const existing = previous ? await readBindingRecord(previous) : undefined;
  if (input.previousNickname !== undefined && !existing) {
    throw new Error(
      "The original nickname no longer exists. Refresh and try again.",
    );
  }
  if (
    previous !== nickname &&
    (await LocalStorage.getItem(bindingPrefix + nickname)) !== undefined
  ) {
    throw new Error(
      "That nickname is already in use. Choose another nickname.",
    );
  }

  const tag = input.tag !== undefined ? normalizeTag(input.tag) : existing?.tag;

  const record: BindingRecord = {
    kind: input.kind,
    target,
    pinned: input.pinned ?? existing?.pinned ?? false,
    ...(tag ? { tag } : {}),
  };

  await writeBindingRecord(nickname, record);
  if (previous && previous !== nickname) {
    await LocalStorage.removeItem(bindingPrefix + previous);
  }

  return {
    nickname,
    kind: record.kind,
    target: record.target,
    pinned: record.pinned,
    ...(record.tag ? { tag: record.tag } : {}),
  };
}

export async function setBindingPinned(
  nickname: string,
  pinned: boolean,
): Promise<void> {
  const key = normalizeNickname(nickname);
  if (!key) return;
  const existing = await readBindingRecord(key);
  if (!existing) return;
  await writeBindingRecord(key, { ...existing, pinned });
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

export async function resolveLaunchQuery(
  query: string | undefined,
): Promise<LaunchTarget | undefined> {
  const bindings = await readBindings();
  const binding = findBindingByNickname(bindings, query);
  if (binding) return bindingToLaunchTarget(binding);
  return resolveDirectTarget(query);
}
