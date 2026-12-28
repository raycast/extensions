export type SessionKind = "pre" | "regular" | "post" | "overnight";

export interface SessionDef {
  kind: SessionKind;
  start: string; // HH:MM market-local
  end: string; // HH:MM market-local; earlier than start means it ends the next day
  /** Days relative to the trading day on which the session starts (-1: the evening before). */
  startDayOffset?: number;
  firstTradingDate?: string; // YYYY-MM-DD, including sessions starting the previous evening
  label?: string;
}

export interface Market {
  id: string;
  name: string;
  shortName: string;
  city: string;
  country: string;
  flag: string;
  /** The exchange's home page. */
  website?: string;
  timeZone: string;
  weekend: number[]; // 0 = Sunday
  calendar: string;
  sessions: SessionDef[];
}

export interface MarketsFile {
  version: number;
  markets: Market[];
}

export interface Holiday {
  date: string; // YYYY-MM-DD market-local
  name: string;
}

export interface EarlyClose {
  date: string;
  close: string; // HH:MM market-local
  name: string;
}

export interface CalendarData {
  completeYears: number[];
  holidays: Holiday[];
  earlyCloses: EarlyClose[];
}

export interface HolidaysFile {
  version: number;
  generatedAt: string;
  years: number[];
  calendars: Record<string, CalendarData>;
}
