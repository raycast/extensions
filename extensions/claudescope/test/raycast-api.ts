/** Stands in for the parts of @raycast/api that src/lib/claudescope.ts uses. */
export enum LaunchType {
  UserInitiated = "userInitiated",
  Background = "background",
}

export type CommandMode = "view" | "no-view" | "menu-bar";

export const environment = { launchType: LaunchType.UserInitiated, commandMode: "view" as CommandMode };

export const preferences: { executablePath?: string } = {};

export function getPreferenceValues() {
  return preferences;
}

const stored = new Map<string, string>();

export function clearCaches(): void {
  stored.clear();
}

/** Like Raycast's own, it outlives one run of a command. */
export class Cache {
  private readonly namespace: string;

  constructor(options?: { namespace?: string }) {
    this.namespace = options?.namespace ?? "";
  }

  get(key: string): string | undefined {
    return stored.get(`${this.namespace}/${key}`);
  }

  set(key: string, value: string): void {
    stored.set(`${this.namespace}/${key}`, value);
  }

  remove(key: string): boolean {
    return stored.delete(`${this.namespace}/${key}`);
  }
}
