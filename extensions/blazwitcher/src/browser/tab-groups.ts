import { open, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { EgoSession } from "./ego-session";
import type {
  BrowserEntry,
  ChromeTabGroup,
  ChromeTabGroupColor,
  Profile,
} from "../types";

const colors: ChromeTabGroupColor[] = [
  "grey",
  "blue",
  "red",
  "yellow",
  "green",
  "pink",
  "purple",
  "cyan",
  "orange",
];
const sessionHeaderSize = 8;
const maxSessionBytes = 16 * 1024 * 1024;
// Chromium components/sessions/core/session_service_commands.cc
const setTabWindowCommand = 0;
const tabClosedCommand = 16;
const windowClosedCommand = 17;
const setTabGroupCommand = 25;
const setTabGroupMetadataCommand = 27;

function alignToFour(value: number) {
  return (value + 3) & ~3;
}

function groupAssignment(payload: Buffer) {
  if (payload.length !== 32) return;
  const tabId = payload.readInt32LE(0);
  if (tabId <= 0) return;
  return {
    tabId: String(tabId),
    groupId: payload[24] ? payload.subarray(8, 24).toString("hex") : undefined,
  };
}

function groupMetadata(payload: Buffer): ChromeTabGroup | undefined {
  if (payload.length < 28 || payload.readUInt32LE(0) > payload.length - 4)
    return;
  const titleLength = payload.readUInt32LE(20);
  const titleEnd = 24 + titleLength * 2;
  const colorOffset = alignToFour(titleEnd);
  if (titleEnd > payload.length || colorOffset + 4 > payload.length) return;
  const color = colors[payload.readUInt32LE(colorOffset)];
  if (!color) return;
  return {
    id: payload.subarray(4, 20).toString("hex"),
    title: payload.toString("utf16le", 24, titleEnd),
    color,
  };
}

/** 一次扫描同时还原标签的最终窗口与组。会话轮换或写入不完整时不推断归属。 */
function parseSession(buffer: Buffer, ego?: EgoSession) {
  if (
    buffer.length < sessionHeaderSize ||
    buffer.toString("ascii", 0, 4) !== "SNSS" ||
    buffer.readUInt32LE(4) !== 3
  )
    return;

  const windows = new Map<string, string>();
  const closedWindows = new Set<string>();
  const assignments = new Map<string, string>();
  const groups = new Map<string, ChromeTabGroup>();
  let offset = sessionHeaderSize;
  while (offset + 3 <= buffer.length) {
    const size = buffer.readUInt16LE(offset);
    const end = offset + 2 + size;
    if (size < 1 || end > buffer.length) return;
    const command = buffer[offset + 2];
    const payload = buffer.subarray(offset + 3, end);
    ego?.read(command, payload);
    if (command === setTabWindowCommand) {
      if (payload.length !== 8) return;
      const windowId = payload.readInt32LE(0);
      const tabId = payload.readInt32LE(4);
      if (windowId <= 0 || tabId <= 0) return;
      windows.set(String(tabId), String(windowId));
    } else if (
      command === tabClosedCommand ||
      command === windowClosedCommand
    ) {
      // macOS 的 ClosedPayload 包含 ID、对齐填充和 64 位时间戳。
      if (payload.length !== 16) return;
      const id = String(payload.readInt32LE(0));
      if (command === windowClosedCommand) closedWindows.add(id);
      else {
        windows.delete(id);
        assignments.delete(id);
      }
    } else if (command === setTabGroupCommand) {
      const assignment = groupAssignment(payload);
      if (assignment?.groupId)
        assignments.set(assignment.tabId, assignment.groupId);
      else if (assignment) assignments.delete(assignment.tabId);
    } else if (command === setTabGroupMetadataCommand) {
      const group = groupMetadata(payload);
      if (group) groups.set(group.id, group);
    }
    offset = end;
  }
  if (offset !== buffer.length) return;
  for (const [tabId, windowId] of windows) {
    if (!closedWindows.has(windowId)) continue;
    windows.delete(tabId);
    assignments.delete(tabId);
  }

  const result = new Map<string, ChromeTabGroup>();
  for (const [tabId, groupId] of assignments) {
    const group = groups.get(groupId);
    if (group) result.set(tabId, group);
  }
  return { windows, groups: result, ego };
}

export function parseTabGroups(buffer: Buffer): Map<string, ChromeTabGroup> {
  return parseSession(buffer)?.groups ?? new Map();
}

async function latestSession(profile: Profile, minModifiedMs: number) {
  try {
    const directory = path.join(profile.path, "Sessions");
    let latest: { file: string; modified: number; size: number } | undefined;
    for (const item of await readdir(directory, { withFileTypes: true })) {
      if (!item.isFile() || !item.name.startsWith("Session_")) continue;
      const file = path.join(directory, item.name);
      const { mtimeMs: modified, size } = await stat(file);
      if (modified < minModifiedMs) continue;
      if (
        !latest ||
        modified > latest.modified ||
        (modified === latest.modified && file > latest.file)
      )
        latest = { file, modified, size };
    }
    if (!latest || latest.size > maxSessionBytes) return;
    // 固定读取上限，多读一个字节以识别 stat 后的追加写入。
    const handle = await open(latest.file, "r");
    try {
      const buffer = Buffer.alloc(latest.size + 1);
      const { bytesRead } = await handle.read(buffer);
      if (bytesRead !== latest.size) return;
      const session = parseSession(
        buffer.subarray(0, bytesRead),
        profile.browserId === "egolite" ? new EgoSession() : undefined,
      );
      if (session) return { ...session, profile, modified: latest.modified };
    } finally {
      await handle.close();
    }
  } catch {
    // 浏览器可能正在轮换会话文件，保留实时标签，不回退到旧会话。
  }
}

async function readSessions(profiles: Profile[], minModifiedMs = 0) {
  const unique = [...new Map(profiles.map((p) => [p.path, p])).values()];
  const sessions = [];
  // 限制同时驻留内存的会话文件数量。
  const concurrency = 2;
  for (let i = 0; i < unique.length; i += concurrency) {
    const batch = await Promise.all(
      unique
        .slice(i, i + concurrency)
        .map((profile) => latestSession(profile, minModifiedMs)),
    );
    for (const session of batch) if (session) sessions.push(session);
  }
  return sessions;
}

export async function readTabGroups(
  profiles: Profile[],
  minModifiedMs?: number,
): Promise<Map<string, ChromeTabGroup>> {
  const profileGroups = await readSessions(profiles, minModifiedMs);
  // 按会话更新时间从旧到新合并，多配置若出现同 tabId，由最新活跃会话确定性胜出。
  profileGroups.sort((a, b) => a.modified - b.modified);
  const result = new Map<string, ChromeTabGroup>();
  for (const { groups } of profileGroups)
    for (const [tabId, group] of groups) result.set(tabId, group);
  return result;
}

/** 仅对本次浏览器启动后的唯一窗口/标签配对补全 Profile 和标签组。 */
export async function enrichSessionTabs(
  tabs: BrowserEntry[],
  profiles: Profile[],
  minModifiedMs?: number,
): Promise<BrowserEntry[]> {
  if (
    !Number.isFinite(minModifiedMs) ||
    (!profiles.some((p) => p.browserId === "egolite") &&
      !tabs.some((tab) => !tab.incognito && tab.windowId && tab.tabId))
  )
    return tabs;
  const sessions = await readSessions(profiles, minModifiedMs);
  const enriched = tabs.map((tab) => {
    const { tabId, windowId, browserId } = tab;
    if (tab.incognito || !tabId || !windowId || tab.source !== "tab")
      return tab;
    const matches = sessions.filter(
      ({ profile, windows }) =>
        (!browserId || !profile.browserId || browserId === profile.browserId) &&
        windows.get(tabId) === windowId,
    );
    if (matches.length !== 1) return tab;
    const { profile, groups, ego } = matches[0];
    if (tab.profile && tab.profile.path !== profile.path) return tab;
    const tabGroup = groups.get(tabId);
    const name = ego?.windowName(windowId);
    return {
      ...tab,
      profile,
      ...(tabGroup && { tabGroup }),
      ...(name !== undefined && { egoWindowName: name }),
    };
  });

  if (!sessions.some(({ ego }) => ego)) return enriched;
  // A newly opened live tab may not be flushed yet. Its window is known
  // when a sibling from the same JXA enumeration has a verified SNSS pair.
  const confirmed = new Map<string, BrowserEntry | undefined>();
  for (const tab of enriched) {
    if (!tab.windowId || tab.egoWindowName === undefined) continue;
    const previous = confirmed.get(tab.windowId);
    if (!confirmed.has(tab.windowId)) confirmed.set(tab.windowId, tab);
    else if (previous?.profile !== tab.profile)
      confirmed.set(tab.windowId, undefined);
  }
  for (const [i, tab] of enriched.entries()) {
    if (
      tab.browserId !== "egolite" ||
      tab.incognito ||
      tab.profile ||
      !tab.windowId ||
      !tab.tabId
    )
      continue;
    const peer = confirmed.get(tab.windowId);
    if (peer)
      enriched[i] = {
        ...tab,
        profile: peer.profile,
        egoWindowName: peer.egoWindowName,
      };
  }
  const liveWindows = new Set(
    tabs.flatMap((t) => (t.windowId ? [t.windowId] : [])),
  );
  const liveTabs = new Set(tabs.flatMap((t) => (t.tabId ? [t.tabId] : [])));
  for (const { ego, profile, windows, groups } of sessions) {
    if (!ego) continue;
    // A visible window is authoritative even if the file still lists closed tabs.
    for (const tab of ego.backgroundTabs(
      profile,
      windows,
      liveWindows,
      liveTabs,
    )) {
      const tabGroup = groups.get(tab.tabId!);
      enriched.push(tabGroup ? { ...tab, tabGroup } : tab);
      liveTabs.add(tab.tabId!);
    }
  }
  return enriched;
}
