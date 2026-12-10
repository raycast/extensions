import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";

// Food preferences the user asked the AI to remember. Kept in this extension's encrypted LocalStorage,
// so they last until forgotten and don't depend on what Raycast's chat memory happens to recall.

const KEY = "memories";
const MAX = 50;

export type Memory = {
  id: string;
  /** The preference in the user's words, e.g. "Only pancakes from Uncle Peter's; chocolate is my favourite". */
  text: string;
  dish?: string;
  restaurant?: string;
  itemId?: string;
  foodCourtId?: string;
  /** The options picked for that dish, as `choicesKey` gives them. */
  optionsKey?: string;
  /** The same options, readable: "Salted, 150Gm". */
  options?: string;
  /** The `optionId`s picked, to pass to `add-to-cart` again. */
  optionIds?: string[];
  /** The user said to order this dish straight away, without confirming. */
  orderWithoutAsking?: boolean;
  savedAt: string;
};

export async function getMemories(): Promise<Memory[]> {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? (list as Memory[]) : [];
  } catch {
    return [];
  }
}

async function save(list: Memory[]): Promise<void> {
  await LocalStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
}

export async function addMemory(m: Omit<Memory, "id" | "savedAt">): Promise<Memory> {
  const list = await getMemories();
  const memory: Memory = {
    ...m,
    text: m.text.trim().slice(0, 300),
    id: randomUUID().slice(0, 8),
    savedAt: new Date().toISOString(),
  };
  // A newer preference about the same dish replaces the old one.
  const kept = memory.itemId ? list.filter((x) => x.itemId !== memory.itemId) : list;
  await save([...kept, memory]);
  return memory;
}

export async function removeMemory(id: string): Promise<Memory | undefined> {
  const list = await getMemories();
  const found = list.find((x) => x.id === id);
  if (found) await save(list.filter((x) => x.id !== id));
  return found;
}

/** Dishes the user said may be ordered without confirming: item ID → the options they come with. */
export async function autoOrderItemIds(): Promise<Map<string, string>> {
  return new Map(
    (await getMemories())
      .filter((m) => m.orderWithoutAsking && m.itemId)
      .map((m) => [m.itemId as string, m.optionsKey ?? ""]),
  );
}
