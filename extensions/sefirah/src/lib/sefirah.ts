import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { open } from "@raycast/api";
import { executeSQL } from "@raycast/utils";

const execFileAsync = promisify(execFile);

/** Package identity of the Sefirah MSIX (Microsoft Store ID 9PJV6D1JPG0H). */
const PACKAGE_PREFIX = "shrimqy.Seki-PhoneLink_";
const APP_ID = "App";

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

export function packageFamilyName(): string | undefined {
  const packages = join(process.env.LOCALAPPDATA ?? "", "Packages");
  if (!existsSync(packages)) return undefined;
  return readdirSync(packages).find((name) => name.startsWith(PACKAGE_PREFIX));
}

export function dataDir(): string | undefined {
  const pfn = packageFamilyName();
  if (!pfn) return undefined;
  const dir = join(process.env.LOCALAPPDATA ?? "", "Packages", pfn, "LocalState");
  return existsSync(dir) ? dir : undefined;
}

export function dbPath(): string | undefined {
  const dir = dataDir();
  const path = dir && join(dir, "sefirah.db");
  return path && existsSync(path) ? path : undefined;
}

export class SefirahNotInstalledError extends Error {
  constructor() {
    super("Sefirah isn't installed, or hasn't been run yet.");
    this.name = "SefirahNotInstalledError";
  }
}

export interface UserSettings {
  ReceivedFilesPath?: string;
  RemoteStoragePath?: string;
  ScrcpyPath?: string;
  AdbPath?: string;
}

export function readUserSettings(): UserSettings {
  const dir = dataDir();
  if (!dir) return {};
  try {
    return JSON.parse(readFileSync(join(dir, "user_settings.json"), "utf8")) as UserSettings;
  } catch {
    return {};
  }
}

/** Icon PNGs Sefirah caches for each phone app, at Devices/<deviceId>/Icons/<package>.png. */
export function appIconPath(deviceId: string, packageName: string | null | undefined): string | undefined {
  const dir = dataDir();
  if (!dir || !packageName) return undefined;
  const path = join(dir, "Devices", deviceId, "Icons", `${packageName}.png`);
  return existsSync(path) ? path : undefined;
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

async function query<T>(sql: string): Promise<T[]> {
  const path = dbPath();
  if (!path) throw new SefirahNotInstalledError();
  return executeSQL<T>(path, sql);
}

/** Escape a value for a single-quoted SQL literal (executeSQL takes no bound parameters). */
function lit(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** sqlite-net stores DateTime as .NET ticks of local wall-clock time. */
function ticksToDate(ticks: bigint): Date {
  const ms = Number((ticks - 621355968000000000n) / 10000n);
  const asUtc = new Date(ms);
  return new Date(ms + asUtc.getTimezoneOffset() * 60_000);
}

export interface PairedDevice {
  id: string;
  name: string;
  model: string;
  lastConnected?: Date;
  addresses: string[];
}

export async function getPairedDevices(): Promise<PairedDevice[]> {
  const rows = await query<{
    DeviceId: string;
    Name: string | null;
    Model: string | null;
    /** Cast to text: 64-bit ticks lose precision as a JS number. */
    LastConnected: string | null;
    Addresses: string | null;
  }>("SELECT DeviceId, Name, Model, CAST(LastConnected AS TEXT) AS LastConnected, Addresses FROM PairedDeviceEntity");
  return rows
    .map((r) => {
      let addresses: string[] = [];
      try {
        addresses = (JSON.parse(r.Addresses ?? "[]") as { Address: string; IsEnabled?: boolean }[])
          .filter((a) => a.IsEnabled !== false)
          .map((a) => a.Address);
      } catch {
        // leave empty
      }
      return {
        id: r.DeviceId,
        name: r.Name ?? "Phone",
        model: r.Model ?? "",
        lastConnected: r.LastConnected ? ticksToDate(BigInt(r.LastConnected)) : undefined,
        addresses,
      };
    })
    .sort((a, b) => (b.lastConnected?.getTime() ?? 0) - (a.lastConnected?.getTime() ?? 0));
}

// --- Contacts ---------------------------------------------------------------

/** Compare phone numbers by their last 10 digits. */
export function phoneKey(number: string): string {
  const digits = number.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export type ContactBook = Map<string, string>;

export async function getContactBook(): Promise<ContactBook> {
  const rows = await query<{ Number: string | null; DisplayName: string | null }>(
    `SELECT p.Number, c.DisplayName FROM PhoneNumberEntity p JOIN ContactEntity c ON c.Key = p.ContactKey`,
  );
  const book: ContactBook = new Map();
  for (const r of rows) {
    if (r.Number && r.DisplayName) book.set(phoneKey(r.Number), r.DisplayName);
  }
  return book;
}

export function contactName(book: ContactBook, number: string | null | undefined): string {
  if (!number) return "Unknown";
  return book.get(phoneKey(number)) ?? number;
}

// --- Messages ---------------------------------------------------------------

export interface Conversation {
  key: string;
  deviceId: string;
  threadId: number;
  addresses: string[];
  title: string;
  lastMessage: string;
  lastMessageAt: Date;
  unread: boolean;
}

export async function getConversations(book: ContactBook, limit = 200): Promise<Conversation[]> {
  const rows = await query<{
    Key: string;
    DeviceId: string;
    ThreadId: number;
    AddressesJson: string | null;
    LastMessageTimestamp: number;
    LastMessage: string | null;
    HasRead: number;
  }>(
    `SELECT Key, DeviceId, ThreadId, AddressesJson, LastMessageTimestamp, LastMessage, HasRead
     FROM ConversationEntity ORDER BY LastMessageTimestamp DESC LIMIT ${Math.floor(limit)}`,
  );
  return rows.map((r) => {
    let addresses: string[] = [];
    try {
      addresses = JSON.parse(r.AddressesJson ?? "[]") as string[];
    } catch {
      // leave empty
    }
    return {
      key: r.Key,
      deviceId: r.DeviceId,
      threadId: r.ThreadId,
      addresses,
      title: addresses.length ? addresses.map((a) => contactName(book, a)).join(", ") : "Unknown",
      lastMessage: r.LastMessage ?? "",
      lastMessageAt: new Date(r.LastMessageTimestamp),
      unread: !r.HasRead,
    };
  });
}

export interface Message {
  key: string;
  body: string;
  at: Date;
  sent: boolean;
  address: string;
  hasAttachment: boolean;
}

export async function getMessages(conversationKey: string, limit = 50): Promise<Message[]> {
  const rows = await query<{
    Key: string;
    Body: string | null;
    Timestamp: number;
    MessageType: number;
    Address: string | null;
    Attachments: number;
  }>(
    `SELECT m.Key, m.Body, m.Timestamp, m.MessageType, m.Address,
       (SELECT COUNT(*) FROM AttachmentEntity a WHERE a.MessageKey = m.Key) AS Attachments
     FROM MessageEntity m WHERE m.ConversationKey = ${lit(conversationKey)}
     ORDER BY m.Timestamp DESC LIMIT ${Math.floor(limit)}`,
  );
  return rows.map((r) => ({
    key: r.Key,
    body: r.Body ?? "",
    at: new Date(r.Timestamp),
    // Android Telephony: 1 = inbox, 2 = sent, 4 = outbox, 5 = failed, 6 = queued
    sent: r.MessageType !== 1,
    address: r.Address ?? "",
    hasAttachment: r.Attachments > 0,
  }));
}

// --- Calls ------------------------------------------------------------------

/** Sefirah.Data.Enums.CallLogType */
export const CALL_TYPES = [
  "Incoming",
  "Outgoing",
  "Missed",
  "Voicemail",
  "Rejected",
  "Blocked",
  "Answered Elsewhere",
  "Unknown",
] as const;
export type CallType = (typeof CALL_TYPES)[number];

export interface CallLogEntry {
  key: string;
  number: string;
  name: string;
  at: Date;
  durationSeconds: number;
  type: CallType;
}

export async function getCallLog(book: ContactBook, limit = 200): Promise<CallLogEntry[]> {
  const rows = await query<{
    Key: string;
    PhoneNumber: string | null;
    TimestampMillis: number;
    DurationSeconds: number;
    CallType: number;
  }>(
    `SELECT Key, PhoneNumber, TimestampMillis, DurationSeconds, CallType
     FROM CallLogEntity ORDER BY TimestampMillis DESC LIMIT ${Math.floor(limit)}`,
  );
  return rows.map((r) => ({
    key: r.Key,
    number: r.PhoneNumber ?? "",
    name: contactName(book, r.PhoneNumber),
    at: new Date(r.TimestampMillis),
    durationSeconds: r.DurationSeconds,
    type: CALL_TYPES[r.CallType] ?? "Unknown",
  }));
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

// --- Notifications -------------------------------------------------------------

export interface PhoneNotification {
  key: string;
  deviceId: string;
  appName: string;
  appPackage: string;
  title: string;
  text: string;
  at: Date;
  pinned: boolean;
}

export async function getNotifications(limit = 100): Promise<PhoneNotification[]> {
  const rows = await query<{
    Key: string;
    DeviceId: string;
    AppName: string | null;
    AppPackage: string | null;
    Title: string | null;
    Text: string | null;
    TimestampMillis: number;
    Pinned: number;
  }>(
    `SELECT Key, DeviceId, AppName, AppPackage, Title, Text, TimestampMillis, Pinned
     FROM NotificationEntity ORDER BY Pinned DESC, TimestampMillis DESC LIMIT ${Math.floor(limit)}`,
  );
  return rows.map((r) => ({
    key: r.Key,
    deviceId: r.DeviceId,
    appName: r.AppName ?? r.AppPackage ?? "App",
    appPackage: r.AppPackage ?? "",
    title: r.Title ?? "",
    text: r.Text ?? "",
    at: new Date(r.TimestampMillis),
    pinned: !!r.Pinned,
  }));
}

// --- Apps -----------------------------------------------------------------------

export interface PhoneApp {
  key: string;
  deviceId: string;
  packageName: string;
  name: string;
  pinned: boolean;
}

export async function getApps(): Promise<PhoneApp[]> {
  const rows = await query<{
    AppKey: string;
    DeviceId: string;
    PackageName: string;
    AppName: string | null;
    Pinned: number;
  }>(`SELECT AppKey, DeviceId, PackageName, AppName, Pinned FROM ApplicationEntity`);
  return rows
    .map((r) => ({
      key: r.AppKey,
      deviceId: r.DeviceId,
      packageName: r.PackageName,
      name: r.AppName ?? r.PackageName,
      pinned: !!r.Pinned,
    }))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name));
}

// --- Summary (used by the widget) ----------------------------------------------

export interface Summary {
  unreadConversations: number;
  missedCallsToday: number;
  notifications: number;
  latestUnread?: { title: string; at: Date };
}

/**
 * Sefirah never marks old threads read, so unread texts are only counted within a recent window.
 * @param unreadWindowDays 0 counts every unread thread.
 */
export async function getSummary(book: ContactBook, unreadWindowDays = 7): Promise<Summary> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  // Calendar days: "Today" (1) starts at local midnight, "Last 7 Days" at midnight six days ago.
  const sinceDate = new Date(startOfDay);
  sinceDate.setDate(sinceDate.getDate() - (unreadWindowDays - 1));
  const since = unreadWindowDays > 0 ? sinceDate.getTime() : 0;
  const [counts] = await query<{ unread: number; missed: number; notifications: number }>(
    `SELECT
       (SELECT COUNT(*) FROM ConversationEntity WHERE HasRead = 0 AND LastMessageTimestamp >= ${since}) AS unread,
       (SELECT COUNT(*) FROM CallLogEntity WHERE CallType = 2 AND TimestampMillis >= ${startOfDay.getTime()}) AS missed,
       (SELECT COUNT(*) FROM NotificationEntity) AS notifications`,
  );
  const [latest] = await query<{ AddressesJson: string | null; LastMessageTimestamp: number }>(
    `SELECT AddressesJson, LastMessageTimestamp FROM ConversationEntity
     WHERE HasRead = 0 AND LastMessageTimestamp >= ${since}
     ORDER BY LastMessageTimestamp DESC LIMIT 1`,
  );
  let latestUnread: Summary["latestUnread"];
  if (latest) {
    let addresses: string[] = [];
    try {
      addresses = JSON.parse(latest.AddressesJson ?? "[]") as string[];
    } catch {
      // leave empty
    }
    latestUnread = {
      title: addresses.map((a) => contactName(book, a)).join(", ") || "Unknown",
      at: new Date(latest.LastMessageTimestamp),
    };
  }
  return {
    unreadConversations: counts?.unread ?? 0,
    missedCallsToday: counts?.missed ?? 0,
    notifications: counts?.notifications ?? 0,
    latestUnread,
  };
}

// ---------------------------------------------------------------------------
// Live connection state (no API: read Sefirah.exe's open TCP sockets)
// ---------------------------------------------------------------------------

export interface ConnectionState {
  running: boolean;
  /** Remote addresses of phones with an established socket to Sefirah. */
  connectedAddresses: string[];
  serverPort?: number;
}

async function sefirahPids(): Promise<number[]> {
  const { stdout } = await execFileAsync("tasklist.exe", ["/FI", "IMAGENAME eq Sefirah.exe", "/FO", "CSV", "/NH"], {
    windowsHide: true,
  });
  return stdout
    .split(/\r?\n/)
    .map((line) => line.split('","'))
    .filter((cols) => cols.length > 1 && /sefirah\.exe/i.test(cols[0]))
    .map((cols) => Number(cols[1]))
    .filter((n) => Number.isFinite(n));
}

/** "192.168.1.5:5150" or "[::ffff:192.168.1.5]:5150" → { host, port } */
function splitEndpoint(endpoint: string): { host: string; port: number } {
  const i = endpoint.lastIndexOf(":");
  const host = endpoint
    .slice(0, i)
    .replace(/^\[|\]$/g, "")
    .replace(/^::ffff:/i, "")
    .replace(/%\d+$/, "");
  return { host, port: Number(endpoint.slice(i + 1)) };
}

export async function getConnectionState(): Promise<ConnectionState> {
  const pids = await sefirahPids();
  if (!pids.length) return { running: false, connectedAddresses: [] };

  const { stdout } = await execFileAsync("netstat.exe", ["-ano", "-p", "TCP"], { windowsHide: true });
  const { stdout: stdout6 } = await execFileAsync("netstat.exe", ["-ano", "-p", "TCPv6"], { windowsHide: true });

  const connected = new Set<string>();
  let serverPort: number | undefined;
  for (const line of `${stdout}\n${stdout6}`.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (cols.length < 5 || !cols[0].startsWith("TCP")) continue;
    const [, local, remote, state, pid] = cols;
    if (!pids.includes(Number(pid))) continue;
    const l = splitEndpoint(local);
    const r = splitEndpoint(remote);
    if (state === "LISTENING" && l.port >= 5149 && l.port <= 5169) serverPort ??= l.port;
    // Sefirah's server listens on 5150–5169; it can also dial the phone on those ports.
    const sefirahSocket = (l.port >= 5149 && l.port <= 5169) || (r.port >= 5149 && r.port <= 5169);
    if (state === "ESTABLISHED" && sefirahSocket && r.host !== "127.0.0.1" && r.host !== "::1") {
      connected.add(r.host);
    }
  }
  return { running: true, connectedAddresses: [...connected], serverPort };
}

export function isDeviceConnected(device: PairedDevice, state: ConnectionState): boolean {
  if (!state.running) return false;
  return device.addresses.some((a) => state.connectedAddresses.includes(a));
}

/** Phones can roam to a new IP, so fall back to "any live socket" when only one phone is paired. */
export function connectedDevice(devices: PairedDevice[], state: ConnectionState): PairedDevice | undefined {
  const match = devices.find((d) => isDeviceConnected(d, state));
  if (match) return match;
  return devices.length === 1 && state.running && state.connectedAddresses.length ? devices[0] : undefined;
}

// ---------------------------------------------------------------------------
// Launching
// ---------------------------------------------------------------------------

export async function launchSefirah(): Promise<void> {
  const pfn = packageFamilyName();
  if (!pfn) throw new SefirahNotInstalledError();
  await execFileAsync("explorer.exe", [`shell:AppsFolder\\${pfn}!${APP_ID}`], { windowsHide: true }).catch((e) => {
    // explorer.exe exits with code 1 even when it succeeds
    if ((e as { code?: number }).code !== 1) throw e;
  });
}

/** sefirah://<android.package> makes Sefirah start scrcpy with that app on a virtual display. */
export async function mirrorApp(packageName: string): Promise<void> {
  if (!/^[A-Za-z0-9_.]+$/.test(packageName)) throw new Error(`Not a package name: ${packageName}`);
  await open(`sefirah://${packageName}`);
}

export function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return "now";
  if (min < 60) return `${min}m`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
