export interface Host {
  name: string;
  path: string;
}

export interface Preferences {
  /** Paths of pinned hosts, in the order they are shown */
  pinned: string[];
  /** Paths of hosts removed from the list */
  removed: string[];
}

export const emptyPreferences: Preferences = { pinned: [], removed: [] };

export function arrangeHosts(hosts: Host[], { pinned, removed }: Preferences, searchText: string) {
  const query = searchText.toLocaleLowerCase();
  const matches = hosts.filter((host) => !removed.includes(host.path) && host.name.toLocaleLowerCase().includes(query));

  return {
    pinned: pinned.flatMap((path) => matches.filter((host) => host.path === path)),
    others: matches.filter((host) => !pinned.includes(host.path)),
  };
}

export function pin(preferences: Preferences, path: string): Preferences {
  return { ...preferences, pinned: [...preferences.pinned.filter((p) => p !== path), path] };
}

export function unpin(preferences: Preferences, path: string): Preferences {
  return { ...preferences, pinned: preferences.pinned.filter((p) => p !== path) };
}

export function remove(preferences: Preferences, path: string): Preferences {
  return { pinned: unpin(preferences, path).pinned, removed: [...preferences.removed, path] };
}

/** Swaps a pinned host with another pinned host, so a move always changes what is on screen. */
export function swapPinned(preferences: Preferences, path: string, otherPath: string): Preferences {
  const pinned = preferences.pinned.map((p) => (p === path ? otherPath : p === otherPath ? path : p));
  return { ...preferences, pinned };
}
