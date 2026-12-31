import { DiscordTargetKind, isValidTarget, normalizeTarget } from "./discord";

export const bindingPrefix = "binding:";
export const nicknameMaxLength = 40;
export const tagMaxLength = 24;
export const noteMaxLength = 80;

export type Binding = {
  nickname: string;
  kind: DiscordTargetKind;
  target: string;
  pinned: boolean;
  tag?: string;
  note?: string;
};

export type BindingRecord = {
  kind: DiscordTargetKind;
  target: string;
  pinned: boolean;
  tag?: string;
  note?: string;
};

const validKinds = new Set<DiscordTargetKind>(["dm", "channel", "user", "server", "invite"]);

const kindAliases: Record<DiscordTargetKind, string[]> = {
  dm: ["dm", "dms", "gc", "gcs", "group", "direct"],
  channel: ["channel", "server channel", "guild"],
  user: ["user", "profile", "person"],
  server: ["server", "guild"],
  invite: ["invite", "join", "discord.gg", "link"],
};

export function isDiscordTargetKind(value: unknown): value is DiscordTargetKind {
  return typeof value === "string" && validKinds.has(value as DiscordTargetKind);
}

export function normalizeStoredNickname(value: string | undefined): string | undefined {
  const nickname = value?.trim().replace(/\s+/g, " ").toLowerCase();
  if (!nickname || nickname.length > nicknameMaxLength) return undefined;
  if (!/^[a-z0-9][a-z0-9 ._:-]{0,39}$/i.test(nickname)) return undefined;
  return nickname;
}

export function normalizeNickname(value: string | undefined): string | undefined {
  const nickname = normalizeStoredNickname(value);
  if (!nickname || nickname.includes(":")) return undefined;
  return nickname;
}

export function normalizeTag(value: string | undefined): string | undefined {
  const tag = value?.trim().replace(/\s+/g, " ");
  if (!tag || tag.length > tagMaxLength) return undefined;
  return tag;
}

export function normalizeNote(value: string | undefined): string | undefined {
  const note = value?.trim().replace(/\s+/g, " ");
  if (!note || note.length > noteMaxLength) return undefined;
  return note;
}

export function normalizeBindingTarget(kind: DiscordTargetKind, value: string | undefined): string | undefined {
  return normalizeTarget(kind, value);
}

export function isValidBindingTarget(kind: DiscordTargetKind, target: string): boolean {
  return isValidTarget(kind, target);
}

export function parseBindingValue(value: unknown): BindingRecord | undefined {
  if (typeof value !== "string") return undefined;

  try {
    const parsed = JSON.parse(value) as {
      kind?: unknown;
      target?: unknown;
      pinned?: unknown;
      tag?: unknown;
      note?: unknown;
    };

    if (!isDiscordTargetKind(parsed.kind)) return undefined;
    const target = typeof parsed.target === "string" ? parsed.target : undefined;
    if (!target || !isValidBindingTarget(parsed.kind, target)) return undefined;
    if (typeof parsed.pinned !== "boolean") return undefined;

    const tag = typeof parsed.tag === "string" ? normalizeTag(parsed.tag) : undefined;
    const note = typeof parsed.note === "string" ? normalizeNote(parsed.note) : undefined;

    return {
      kind: parsed.kind,
      target,
      pinned: parsed.pinned,
      ...(tag ? { tag } : {}),
      ...(note ? { note } : {}),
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
  const note = normalizeNote(record.note);
  if (tag) payload.tag = tag;
  if (note) payload.note = note;
  return JSON.stringify(payload);
}

export function nicknameFromStorageKey(key: string): string | undefined {
  if (!key.startsWith(bindingPrefix)) return undefined;
  const nickname = key.slice(bindingPrefix.length);
  return normalizeStoredNickname(nickname) === nickname ? nickname : undefined;
}

export function sortBindings(bindings: Binding[]): Binding[] {
  return [...bindings].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) || a.nickname.localeCompare(b.nickname) || a.target.localeCompare(b.target),
  );
}

export function bindingSearchHaystack(binding: Binding): string[] {
  const terms = [binding.nickname, binding.target, binding.kind, ...kindAliases[binding.kind]];
  if (binding.kind === "channel") {
    terms.push(...binding.target.split("/"));
  }
  if (binding.tag) terms.push(binding.tag);
  if (binding.note) terms.push(binding.note);
  return terms;
}

export function matchesBindingQuery(binding: Binding, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return bindingSearchHaystack(binding).some((term) => term.toLowerCase().includes(needle));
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
      ...(record.note ? { note: record.note } : {}),
    });
  }

  return sortBindings(bindings);
}

export function findBindingByNickname(bindings: Binding[], query: string | undefined): Binding | undefined {
  const nickname = normalizeStoredNickname(query);
  if (!nickname) return undefined;
  return bindings.find((binding) => binding.nickname === nickname);
}

export function suggestNicknames(bindings: Binding[], query: string | undefined, limit = 3): string[] {
  const needle = query?.trim().replace(/\s+/g, " ").toLowerCase();
  if (!needle || limit <= 0) return [];

  const sorted = sortBindings(bindings);
  const prefixMatches: string[] = [];
  const substringMatches: string[] = [];
  const seen = new Set<string>();

  for (const binding of sorted) {
    if (seen.has(binding.nickname)) continue;
    if (binding.nickname.startsWith(needle)) {
      seen.add(binding.nickname);
      prefixMatches.push(binding.nickname);
    } else if (binding.nickname.includes(needle)) {
      seen.add(binding.nickname);
      substringMatches.push(binding.nickname);
    }
  }

  return [...prefixMatches, ...substringMatches].slice(0, limit);
}

export function exportBindingsJson(bindings: Binding[]): string {
  return JSON.stringify(
    {
      version: 1,
      shortcuts: sortBindings(bindings),
    },
    null,
    2,
  );
}

export function parseImportPayload(raw: string): { entries: Binding[]; skipped: number } | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }

  let items: unknown[];
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { shortcuts?: unknown }).shortcuts)) {
    items = (parsed as { shortcuts: unknown[] }).shortcuts;
  } else {
    return undefined;
  }

  const entries: Binding[] = [];
  const seen = new Set<string>();
  let skipped = 0;

  for (const item of items) {
    if (!item || typeof item !== "object") {
      skipped += 1;
      continue;
    }

    const candidate = item as {
      nickname?: unknown;
      kind?: unknown;
      target?: unknown;
      pinned?: unknown;
      tag?: unknown;
      note?: unknown;
    };

    const nickname = typeof candidate.nickname === "string" ? normalizeNickname(candidate.nickname) : undefined;
    if (!nickname || !isDiscordTargetKind(candidate.kind)) {
      skipped += 1;
      continue;
    }

    const target =
      typeof candidate.target === "string" ? normalizeBindingTarget(candidate.kind, candidate.target) : undefined;
    if (!target || seen.has(nickname)) {
      skipped += 1;
      continue;
    }

    const pinned = typeof candidate.pinned === "boolean" ? candidate.pinned : false;
    const tag = typeof candidate.tag === "string" ? normalizeTag(candidate.tag) : undefined;
    const note = typeof candidate.note === "string" ? normalizeNote(candidate.note) : undefined;

    seen.add(nickname);
    entries.push({
      nickname,
      kind: candidate.kind,
      target,
      pinned,
      ...(tag ? { tag } : {}),
      ...(note ? { note } : {}),
    });
  }

  return { entries, skipped };
}
