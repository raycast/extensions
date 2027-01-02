// Raycast-backed wiring for the session repository. The heavy logic lives in
// session-repo.ts (unit tested against an in-memory KV); this file only binds
// it to @raycast/api LocalStorage. API keys are NEVER stored here.

import { LocalStorage } from "@raycast/api";
import type { KV } from "./kv";
import {
  createSessionRepo,
  MAX_SESSIONS,
  MAX_TURNS_PER_SESSION,
} from "./session-repo";

const raycastKV: KV = {
  async get(key: string): Promise<string | null> {
    const value = await LocalStorage.getItem<string>(key);
    return value ?? null;
  },
  async set(key: string, value: string): Promise<void> {
    await LocalStorage.setItem(key, value);
  },
  async delete(key: string): Promise<void> {
    await LocalStorage.removeItem(key);
  },
};

export const sessionRepo = createSessionRepo(raycastKV);

export { MAX_SESSIONS, MAX_TURNS_PER_SESSION };
