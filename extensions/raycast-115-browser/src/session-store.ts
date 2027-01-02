import type { Session } from "./drive";

export type Destination = { id: string; path: string };

type Storage = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

const activeKey = "session.active";
const oldKeys = ["session.cookie", "session.open"] as const;

function parse(stored: string | undefined): Session | undefined {
  if (!stored) return undefined;
  try {
    const value = JSON.parse(stored) as Session | null;
    if (value?.method === "cookie" && typeof value.cookie === "string" && value.cookie) return value;
    if (
      value?.method === "open" &&
      typeof value.access === "string" &&
      value.access &&
      typeof value.refresh === "string" &&
      value.refresh
    )
      return value;
  } catch {
    /* Re-enter credentials instead of exposing storage contents. */
  }
  return undefined;
}

export function createSessionStore(storage: Storage) {
  let tail: Promise<unknown> = Promise.resolve();
  function serial<T>(fn: () => Promise<T>) {
    const next = tail.then(fn);
    tail = next.catch(() => undefined);
    return next;
  }
  async function read() {
    const active = await storage.get(activeKey);
    if (active !== undefined) return parse(active);

    // Preserve the verified webpage session on upgrades; fall back to Open if it was the only one.
    const cookie = parse(await storage.get(oldKeys[0]));
    const open = parse(await storage.get(oldKeys[1]));
    const session = cookie?.method === "cookie" ? cookie : open?.method === "open" ? open : undefined;
    if (session) {
      await storage.set(activeKey, JSON.stringify(session));
      for (const key of oldKeys) await storage.remove(key);
    }
    return session;
  }

  return {
    get: () => serial(read),
    getDestination: (uid: string) =>
      serial(async (): Promise<Destination | undefined> => {
        const raw = await storage.get("cloud.folder." + uid);
        if (raw === undefined) return undefined;
        try {
          const folder = JSON.parse(raw);
          if (
            typeof folder?.id === "string" &&
            /^\d+$/.test(folder.id) &&
            typeof folder.path === "string" &&
            folder.path
          )
            return { id: folder.id, path: folder.path };
        } catch {
          /* Require a new selection before submitting. */
        }
        throw new Error("Invalid stored destination");
      }),
    setDestination: (uid: string, folder?: Destination) =>
      serial(() => {
        const key = "cloud.folder." + uid;
        return folder ? storage.set(key, JSON.stringify(folder)) : storage.remove(key);
      }),
    set: (session: Session) =>
      serial(async () => {
        await storage.set(activeKey, JSON.stringify(session));
        for (const key of oldKeys) await storage.remove(key);
      }),
    clear: () =>
      serial(async () => {
        for (const key of oldKeys) await storage.remove(key);
        await storage.remove(activeKey);
      }),
    afterRefresh: (oldRefresh: string, session: Session) =>
      serial(async () => {
        const current = await read();
        if (current?.method !== "open" || current.refresh !== oldRefresh || session.method !== "open") return false;
        await storage.set(activeKey, JSON.stringify(session));
        return true;
      }),
  };
}
