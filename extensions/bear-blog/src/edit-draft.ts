import type { Post } from "./bear-api";
import type { EditorValues } from "./post-editor";

export type DraftFields = Partial<Omit<EditorValues, "published_date">> & {
  published_date?: string | null;
};

type Storage = {
  getItem<T extends string>(key: string): Promise<T | undefined>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export async function openEditDraft(
  storage: Storage,
  apiUrl: string,
  post: Post,
) {
  const key = `edit-v1:${apiUrl.trim().toLowerCase().replace(/\/$/, "")}:${post.uid}`;
  const raw = await storage.getItem<string>(key);
  const saved: { original: Post; fields: DraftFields } | undefined =
    raw === undefined ? undefined : JSON.parse(raw);
  // Retain the original version for the editor's three-way merge after reopening.
  const original = saved?.original ?? { ...post, token: undefined };
  let fields = saved?.fields ?? {};
  let pending = Promise.resolve();
  let revision = 0;

  function write(persist: () => Promise<void>) {
    const current = ++revision;
    pending = pending
      .catch(() => {})
      .then(() => {
        if (current === revision) return persist();
      });
    return pending;
  }

  return {
    original,
    restored: saved?.fields,
    change(patch: DraftFields) {
      fields = { ...fields, ...patch };
      return write(() =>
        storage.setItem(key, JSON.stringify({ original, fields })),
      );
    },
    clear() {
      return write(() => storage.removeItem(key));
    },
  };
}

export type EditDraft = Awaited<ReturnType<typeof openEditDraft>>;
