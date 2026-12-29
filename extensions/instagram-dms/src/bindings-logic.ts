import {
  isValidThreadId,
  isValidUsername,
  normalizeThreadId,
  normalizeUsername,
} from "./instagram";

export const bindingPrefix = "binding:";
export const nicknameMaxLength = 40;
export const tagMaxLength = 24;

export type BindingKind = "user" | "group";

export type Binding = {
  nickname: string;
  kind: BindingKind;
  target: string;
  pinned: boolean;
  tag?: string;
};

export type BindingRecord = {
  kind: BindingKind;
  target: string;
  pinned: boolean;
  tag?: string;
};

export function normalizeNickname(
  value: string | undefined,
): string | undefined {
  const nickname = value?.trim().replace(/\s+/g, " ").toLowerCase();
  if (!nickname || nickname.length > nicknameMaxLength) return undefined;
  if (!/^[a-z0-9][a-z0-9 ._:-]{0,39}$/i.test(nickname)) return undefined;
  return nickname;
}

export function normalizeTag(value: string | undefined): string | undefined {
  const tag = value?.trim().replace(/\s+/g, " ");
  if (!tag || tag.length > tagMaxLength) return undefined;
  return tag;
}

export function normalizeBindingTarget(
  kind: BindingKind,
  value: string | undefined,
): string | undefined {
  if (kind === "user") return normalizeUsername(value);
  return normalizeThreadId(value);
}

export function isValidBindingTarget(
  kind: BindingKind,
  target: string,
): boolean {
  return kind === "user" ? isValidUsername(target) : isValidThreadId(target);
}

export function parseBindingValue(value: unknown): BindingRecord | undefined {
  if (typeof value !== "string") return undefined;

  try {
    const parsed = JSON.parse(value) as {
      kind?: unknown;
      target?: unknown;
      pinned?: unknown;
      tag?: unknown;
    };

    const kind =
      parsed.kind === "user" || parsed.kind === "group"
        ? parsed.kind
        : undefined;
    const target =
      typeof parsed.target === "string" ? parsed.target : undefined;
    if (!kind || !target || !isValidBindingTarget(kind, target))
      return undefined;
    if (typeof parsed.pinned !== "boolean") return undefined;

    const tag =
      typeof parsed.tag === "string" ? normalizeTag(parsed.tag) : undefined;

    return {
      kind,
      target: kind === "user" ? target.toLowerCase() : target,
      pinned: parsed.pinned,
      ...(tag ? { tag } : {}),
    };
  } catch {
    return undefined;
  }
}

export function serializeBindingValue(record: BindingRecord): string {
  const payload: BindingRecord = {
    kind: record.kind,
    target: record.target,
    pinned: record.pinned,
  };
  const tag = normalizeTag(record.tag);
  if (tag) payload.tag = tag;
  return JSON.stringify(payload);
}

export function nicknameFromStorageKey(key: string): string | undefined {
  if (!key.startsWith(bindingPrefix)) return undefined;
  const nickname = key.slice(bindingPrefix.length);
  return normalizeNickname(nickname) === nickname ? nickname : undefined;
}

export function sortBindings(bindings: Binding[]): Binding[] {
  return [...bindings].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      a.nickname.localeCompare(b.nickname) ||
      a.target.localeCompare(b.target),
  );
}

export function bindingSearchHaystack(binding: Binding): string[] {
  const terms = [
    binding.nickname,
    binding.target,
    binding.kind,
    binding.kind === "group" ? "gcs" : "dm",
  ];
  if (binding.kind === "user") terms.push(`@${binding.target}`);
  if (binding.tag) terms.push(binding.tag);
  return terms;
}

export function matchesBindingQuery(binding: Binding, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return bindingSearchHaystack(binding).some((term) =>
    term.toLowerCase().includes(needle),
  );
}

export function collectBindings(items: Record<string, unknown>): Binding[] {
  const bindings: Binding[] = [];

  for (const [key, value] of Object.entries(items)) {
    const nickname = nicknameFromStorageKey(key);
    if (!nickname) continue;
    const record = parseBindingValue(value);
    if (!record) continue;
    bindings.push({
      nickname,
      kind: record.kind,
      target: record.target,
      pinned: record.pinned,
      ...(record.tag ? { tag: record.tag } : {}),
    });
  }

  return sortBindings(bindings);
}

export function findBindingByNickname(
  bindings: Binding[],
  query: string | undefined,
): Binding | undefined {
  const nickname = normalizeNickname(query);
  if (!nickname) return undefined;
  return bindings.find((binding) => binding.nickname === nickname);
}
