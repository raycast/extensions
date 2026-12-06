import type { Image } from "@raycast/api";
import type { ReactNode } from "react";
import type { Preferences } from "../lib/prefs";

export interface SelectionInfo {
  paths: string[];
  files: number;
  folders: number;
}

export interface FileAction {
  id: string;
  section: "Clipboard" | "File Management" | "Convert & Compress" | "Developer Tools";
  title: string;
  icon: Image.ImageLike;
  keywords?: string[];
  applies?: (info: SelectionInfo) => boolean;
  /** Either run something, or push a view. */
  run?: (paths: string[], prefs: Preferences) => Promise<void>;
  view?: (paths: string[], prefs: Preferences) => ReactNode;
  /** A ready-made Raycast action, such as Action.OpenWith. */
  element?: (paths: string[]) => ReactNode;
}
