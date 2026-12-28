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
  const text = asTask ? nonEmptyLines(content).map(stripListMarker).join("\n") : content.trim();
  const formatted = formatDailyNoteContent(text, preferences, now);
  // Craft starts a new block at every paragraph, so each line needs its own task marker.
  const markdown = asTask
    ? nonEmptyLines(formatted)
        .map((line) => `- [ ] ${line}`)
        .join("\n")
    : formatted;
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

const nonEmptyLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

const stripListMarker = (line: string) => line.replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, "");
