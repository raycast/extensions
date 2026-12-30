export interface Shortcut {
  id: string;
  category?: string;
  app?: string;
  appBundleId?: string;
  title: string;
  keys: string;
  tags?: string[];
  pinned?: boolean;
  source?: "discover";
  sourceFile?: string;
}

export type NewShortcut = Omit<Shortcut, "id">;

export const UNCATEGORIZED = "Uncategorized";
export const STORAGE_KEY = "shortcuts";
