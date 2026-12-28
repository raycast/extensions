import { Clipboard } from "@raycast/api";
import { formatCraftInternalDate } from "../utils/dateTimeFormatter";
import { formatDailyNoteContent } from "./addToDailyNote";
import { buildCraftApiUrl } from "./aiTools";

export type DailyNoteInput = { content: string; asTask: boolean };

export async function saveDailyNote({ content, asTask }: DailyNoteInput, preferences: Preferences, now = new Date()) {
  const { apiUrl, apiKey, appendPosition } = preferences;
  if (!apiUrl?.trim() || !content.trim()) {
    throw new Error("A Craft API URL and content are required.");
  }

  const url = buildCraftApiUrl(apiUrl.trim().replace(/\/blocks\/*$/, ""), "/blocks");
  const formatted = formatDailyNoteContent(content.trim(), preferences, now);
  const markdown = asTask ? toTaskList(formatted) : formatted;
  const position = {
    date: formatCraftInternalDate(now).replaceAll(".", "-"),
    position: appendPosition === "beginning" ? "start" : "end",
  };

  await Clipboard.copy(markdown);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({ markdown, position }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Craft returned HTTP ${response.status}.`);
  }

  const result = (await response.json()) as { items?: { id?: string }[] } | null;
  if (
    !Array.isArray(result?.items) ||
    !result.items.length ||
    !result.items.every((item) => typeof item?.id === "string" && item.id.trim())
  ) {
    throw new Error("Craft did not confirm the inserted blocks.");
  }
}

// Craft starts a new block at every paragraph, so each line needs its own task marker.
function toTaskList(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, ""))
    .filter(Boolean)
    .map((line) => `- [ ] ${line}`)
    .join("\n");
}
