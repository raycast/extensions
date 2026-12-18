import { useLocalStorage } from "@raycast/utils";

export type Clock = { id: string; label: string; timeZone: string };

export const MAX_CLOCKS = 12;

export function useClocks() {
  return useLocalStorage<Clock[]>("clocks", []);
}

export function moveClock(clocks: Clock[], index: number, offset: -1 | 1) {
  const target = index + offset;
  if (target < 0 || target >= clocks.length) {
    return clocks;
  }
  const reordered = [...clocks];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}
