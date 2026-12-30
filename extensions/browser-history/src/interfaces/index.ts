import { ReactNode } from "react";

export interface SearchResult {
  readonly browser: SupportedBrowsers;
  readonly isLoading: boolean;
  readonly permissionView?: ReactNode;
  readonly data?: HistoryEntry[] | undefined;
}
export interface HistoryEntry {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly lastVisited: Date;
  readonly browser: SupportedBrowsers;
}

export enum SupportedBrowsers {
  Chrome = "Chrome",
  Firefox = "Firefox",
  Safari = "Safari",
  Edge = "Edge",
  Brave = "Brave",
  Vivaldi = "Vivaldi",
  Arc = "Arc",
  Opera = "Opera",
  Iridium = "Iridium",
  Orion = "Orion",
  Sidekick = "Sidekick",
  Dia = "Dia",
  Helium = "Helium",
  Comet = "Comet",
  ChatGPTAtlas = "ChatGPTAtlas",
  Zen = "Zen",
  Roar = "Roar",
}

export type HistoryQueryFunction = (table: string, date_field: string, terms: string[]) => string;

export type ChatGPTAtlasLocalState = {
  profile: {
    last_used: string;
    info_cache: Record<string, { name: string; active_time?: number }>;
  };
};
