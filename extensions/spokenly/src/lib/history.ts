import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { HISTORY_DIR } from "./constants";

interface Transcription {
  modelId?: string;
  segments?: Array<{ text?: string }>;
}

interface DictationResult {
  transcriptionData?: Transcription;
  audioFile?: { duration?: number };
}

interface Dictation {
  result?: DictationResult;
  aiPrompt?: { name?: string };
  stages?: Array<{ kind: string; text: string }>;
}

interface DictationEnvelope {
  _0?: { success?: { _0?: Dictation }; failure?: unknown };
}

interface HistoryDocument {
  id?: string;
  creationDate?: number;
  content?: {
    dictation?: DictationEnvelope;
    transcription?: DictationEnvelope;
    fileTranscription?: {
      _0?: {
        audioFile?: { duration?: number };
        title?: string;
        fileName?: string;
        state?: { completed?: { _0?: Transcription }; failed?: unknown };
      };
    };
  };
}

export interface HistoryEntry {
  id: string;
  date: Date;
  text: string;
  rawText: string;
  modelId: string | null;
  modeName: string | null;
  hadAIEdit: boolean;
  duration: number | null;
  title: string | null;
  audioPath: string;
  jsonPath: string;
  isError: boolean;
}

const COCOA_EPOCH_OFFSET = 978_307_200;

export function cocoaToDate(seconds: number): Date {
  return new Date((seconds + COCOA_EPOCH_OFFSET) * 1000);
}

export function listHistoryPaths(historyDir: string = HISTORY_DIR): string[] {
  if (!existsSync(historyDir)) return [];
  const paths: string[] = [];
  for (const folder of readdirSync(historyDir, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const directory = join(historyDir, folder.name);
    try {
      for (const file of readdirSync(directory, { withFileTypes: true })) {
        if (!file.isFile() || !file.name.endsWith(".json")) continue;
        paths.push(join(directory, file.name));
      }
    } catch {
      // A day can disappear when Spokenly applies its retention policy.
    }
  }
  return paths;
}

function segmentText(transcription?: Transcription): string {
  return Array.isArray(transcription?.segments)
    ? transcription.segments
        .map((segment) => segment?.text)
        .filter((text) => typeof text === "string")
        .join("\n")
        .trim()
    : "";
}

export function parseEntry(jsonPath: string): HistoryEntry | null {
  try {
    const entry = JSON.parse(
      readFileSync(jsonPath, "utf-8"),
    ) as HistoryDocument;
    const date = cocoaToDate(entry.creationDate ?? 0);
    if (!Number.isFinite(date.getTime())) return null;

    const file = entry.content?.fileTranscription?._0;
    const envelope = (entry.content?.dictation ?? entry.content?.transcription)
      ?._0;
    if (!file && !envelope) return null;

    const dictation = envelope?.success?._0;
    const transcription =
      file?.state?.completed?._0 ?? dictation?.result?.transcriptionData;
    const stages = (
      Array.isArray(dictation?.stages) ? dictation.stages : []
    ).filter((stage) => stage && typeof stage.text === "string");
    const rawText =
      stages.find((stage) => stage.kind === "original")?.text ??
      segmentText(transcription);
    // Stages are stored in processing order. This preserves the exact pasted
    // text, including leading space, and respects edits that remove all text.
    const text = stages.at(-1)?.text ?? rawText;
    const duration = (file?.audioFile ?? dictation?.result?.audioFile)
      ?.duration;

    return {
      id: typeof entry.id === "string" ? entry.id : jsonPath,
      date,
      text,
      rawText,
      modelId: transcription?.modelId ?? null,
      modeName: dictation?.aiPrompt?.name ?? null,
      hadAIEdit: stages.some((stage) => stage.kind === "ai"),
      duration:
        typeof duration === "number" && Number.isFinite(duration)
          ? duration
          : null,
      title: file?.title || file?.fileName || null,
      audioPath: jsonPath.replace(/\.json$/, ".wav"),
      jsonPath,
      isError: envelope ? !dictation?.result : Boolean(file?.state?.failed),
    };
  } catch {
    return null;
  }
}

export function listHistory(historyDir: string = HISTORY_DIR): HistoryEntry[] {
  return listHistoryPaths(historyDir)
    .map(parseEntry)
    .filter((entry): entry is HistoryEntry => entry !== null)
    .sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function getLatestEntry(
  historyDir: string = HISTORY_DIR,
  include: (entry: HistoryEntry) => boolean = () => true,
): HistoryEntry | null {
  let latest: HistoryEntry | null = null;
  for (const jsonPath of listHistoryPaths(historyDir)) {
    const entry = parseEntry(jsonPath);
    if (entry && include(entry) && (!latest || entry.date > latest.date))
      latest = entry;
  }
  return latest;
}
