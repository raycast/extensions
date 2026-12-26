import { LocalStorage } from "@raycast/api";
import { useEffect, useState } from "react";

type PlayerLists = { saved: string[]; recent: { name: string; viewedAt: number }[] };

const STORAGE_KEY = "player-lists";
const MAX_RECENT = 15;

// Shared by every open view, so the picker and the player grids pushed on top of it stay in sync.
let current: PlayerLists | undefined;
const listeners = new Set<(lists: PlayerLists) => void>();

async function load(): Promise<PlayerLists> {
  if (!current) {
    const stored = await LocalStorage.getItem<string>(STORAGE_KEY);
    current = stored ? (JSON.parse(stored) as PlayerLists) : { saved: [], recent: [] };
  }
  return current;
}

async function update(change: (lists: PlayerLists) => PlayerLists): Promise<void> {
  current = change(await load());
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  listeners.forEach((listener) => listener(current!));
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function isSaved(lists: PlayerLists | undefined, name: string): boolean {
  return lists?.saved.some((saved) => sameName(saved, name)) ?? false;
}

export function recordRecent(name: string): Promise<void> {
  return update((lists) => ({
    ...lists,
    recent: [{ name, viewedAt: Date.now() }, ...lists.recent.filter((p) => !sameName(p.name, name))].slice(
      0,
      MAX_RECENT,
    ),
  }));
}

export function removeRecent(name: string): Promise<void> {
  return update((lists) => ({ ...lists, recent: lists.recent.filter((p) => !sameName(p.name, name)) }));
}

export async function toggleSaved(name: string): Promise<boolean> {
  const wasSaved = isSaved(await load(), name);
  await update((lists) => ({
    ...lists,
    saved: wasSaved ? lists.saved.filter((saved) => !sameName(saved, name)) : [...lists.saved, name],
  }));
  return !wasSaved;
}

export function usePlayerLists() {
  const [lists, setLists] = useState(current);
  useEffect(() => {
    load().then(setLists);
    listeners.add(setLists);
    return () => {
      listeners.delete(setLists);
    };
  }, []);
  return { lists, isLoading: !lists };
}
