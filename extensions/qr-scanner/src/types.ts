import type { Icon, Image } from "@raycast/api";

export type QrCode =
  | { type: "url"; value: string; domain: string; secure: boolean; lookalike: boolean }
  | { type: "wifi"; value: string; ssid: string; password: string; security: string }
  | { type: "otp"; value: string; issuer: string; account: string }
  | { type: "contact"; value: string; name: string; phone: string; email: string }
  | { type: "email"; value: string; address: string; subject: string; body: string }
  | { type: "sms"; value: string; number: string; message: string }
  | { type: "phone"; value: string; number: string }
  | { type: "location"; value: string; latitude: string; longitude: string; label: string }
  | { type: "event"; value: string; title: string; start: string; end: string; location: string }
  | { type: "app"; value: string; appPath: string; appName: string }
  | { type: "text"; value: string };

export type QrType = QrCode["type"];

export type SaveState = "saved" | "history-off" | "otp-off" | "failed";

export type Entry = QrCode & { id: string; scannedAt: string; saveState: SaveState };

export type EntryOf<T extends QrType> = Extract<Entry, { type: T }>;

export type LaunchContext = { entries: Entry[] };

export type Row = { title: string; text: string; icon?: Image.ImageLike };

export type Primary = { title: string; icon: Icon; run: (note?: string) => Promise<void> };
