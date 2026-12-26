import { Clipboard, getSelectedText } from "@raycast/api";

export const YAPCAM_ORIGIN = "https://yapcam.cc";
export const APP_STORE_URL = "https://apps.apple.com/app/id6809358324?pt=128679637&ct=raycast&mt=8";
export const MAX_FRAGMENT_CHARS = 50_000;
export const MAX_SCRIPT_CHARS = 40_000;
export const LONG_SENTENCE_WORDS = 22;

export const PACE_PRESETS = [
  { id: "slow", label: "Thoughtful", wpm: 115, note: "Speeches, wedding toasts, measured delivery" },
  { id: "natural", label: "Natural", wpm: 135, note: "Course lessons, explainers, steady to camera" },
  { id: "conversational", label: "Conversational", wpm: 150, note: "YouTube videos, demos, everyday speaking" },
  { id: "energetic", label: "Short-form", wpm: 170, note: "TikTok, Reels, YouTube Shorts, punchy hooks" },
] as const;

export const TARGET_PRESETS = [
  { label: "30 sec", seconds: 30, note: "Short hook or ad" },
  { label: "60 sec", seconds: 60, note: "Reel, Short, or TikTok" },
  { label: "90 sec", seconds: 90, note: "Product demo" },
  { label: "3 min", seconds: 180, note: "Pitch or toast" },
  { label: "5 min", seconds: 300, note: "YouTube or course lesson" },
  { label: "10 min", seconds: 600, note: "Deep-dive video" },
] as const;

const CHARS_PER_WORD_UNSPACED = 2.5;

export function countWords(script: string): number {
  return script.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

export function effectiveWordCount(script: string): number {
  const words = countWords(script);
  const unspaced = (script.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu) ?? [])
    .length;
  return unspaced > words * 4 ? Math.round(unspaced / CHARS_PER_WORD_UNSPACED) : words;
}

export function speakingSeconds(script: string, wpm = 150): number {
  const safeWpm = Math.max(60, Math.min(260, wpm));
  return Math.round((effectiveWordCount(script) / safeWpm) * 60);
}

export function wordsForSeconds(targetSeconds: number, wpm = 150): number {
  const safeWpm = Math.max(60, Math.min(260, wpm));
  return Math.round((Math.max(0, targetSeconds) / 60) * safeWpm);
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function durationWords(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total} second${total === 1 ? "" : "s"}`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const head = `${minutes} minute${minutes === 1 ? "" : "s"}`;
  if (rest === 0) return head;
  return `${head} ${rest} second${rest === 1 ? "" : "s"}`;
}

export function isScriptTruncated(script: string): boolean {
  return script.trim().length > MAX_FRAGMENT_CHARS;
}

export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+!|<>~]/g, "\\$&");
}

export interface ScriptAnalysis {
  words: number;
  sentences: number;
  paragraphs: number;
  avgWordsPerSentence: number;
  longSentences: { text: string; words: number }[];
}

export function analyzeScript(script: string): ScriptAnalysis {
  const trimmed = script.trim();
  if (!trimmed) {
    return { words: 0, sentences: 0, paragraphs: 0, avgWordsPerSentence: 0, longSentences: [] };
  }
  const words = effectiveWordCount(trimmed);
  const paragraphs = trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;
  const rawSentences = trimmed
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?])\s+|(?<=[。！？])\s*/)
    .map((s) => s.trim())
    .filter((s) => countWords(s) > 0);
  const sentences = rawSentences.length || (words > 0 ? 1 : 0);
  const longSentences = rawSentences
    .map((text) => ({ text, words: effectiveWordCount(text) }))
    .filter((s) => s.words > LONG_SENTENCE_WORDS)
    .sort((a, b) => b.words - a.words);

  return {
    words,
    sentences,
    paragraphs,
    avgWordsPerSentence: sentences > 0 ? Math.round((words / sentences) * 10) / 10 : 0,
    longSentences,
  };
}

/** Encodes script text into base64url for YapCam's zero-upload #s= fragment. */
export function scriptToFragment(script: string): string {
  return Buffer.from(script, "utf8").toString("base64url");
}

export function webTeleprompterUrl(script: string): string {
  const base = `${YAPCAM_ORIGIN}/teleprompter?utm_source=raycast&utm_medium=extension`;
  const trimmed = script.trim();
  if (!trimmed) return base;
  return `${base}#s=${scriptToFragment(trimmed.slice(0, MAX_FRAGMENT_CHARS))}`;
}

export function obsDockUrl(script: string): string {
  const base = `${YAPCAM_ORIGIN}/dock?utm_source=raycast&utm_medium=extension`;
  const trimmed = script.trim();
  if (!trimmed) return base;
  return `${base}#s=${scriptToFragment(trimmed.slice(0, MAX_FRAGMENT_CHARS))}`;
}

export interface IphoneScriptResult {
  id: string;
  url: string;
  autostartUrl: string;
  appLink: string;
  qr?: { path: string; size: number; margin: number };
  words: number;
  speakingSeconds: number;
  keepDays: number;
}

export async function createIphoneScriptLink(script: string, title?: string): Promise<IphoneScriptResult> {
  const trimmed = script.trim();
  if (!trimmed) throw new Error("Enter a script before creating an iPhone link.");
  if (trimmed.length > MAX_SCRIPT_CHARS) {
    throw new Error(`Script exceeds ${MAX_SCRIPT_CHARS.toLocaleString("en-US")} characters.`);
  }
  const response = await fetch(`${YAPCAM_ORIGIN}/api/scripts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "YapCam-Raycast/1.0.0",
    },
    body: JSON.stringify({
      script: trimmed,
      title: title?.trim() || undefined,
      source: "other",
      verbatim: true,
      includeQr: true,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await response.json().catch(() => ({}))) as Partial<IphoneScriptResult> & {
    ok?: boolean;
    error?: string;
  };
  if (!response.ok || !data.ok || !data.id || !data.url || !data.appLink) {
    throw new Error(data.error || `Could not create script link (HTTP ${response.status}).`);
  }
  return {
    id: data.id,
    url: data.url,
    autostartUrl: data.autostartUrl || `${data.url}?autostart=1`,
    appLink: data.appLink,
    qr: data.qr,
    words: data.words ?? effectiveWordCount(trimmed),
    speakingSeconds: data.speakingSeconds ?? speakingSeconds(trimmed, 150),
    keepDays: data.keepDays ?? 30,
  };
}

export function qrSvgDataUri(qr: { path: string; size: number; margin: number }): string {
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 ${qr.size} ${qr.size}">`,
    `<rect width="${qr.size}" height="${qr.size}" rx="1.5" fill="#ffffff"/>`,
    `<path transform="translate(${qr.margin} ${qr.margin})" d="${qr.path}" fill="#111111"/>`,
    `</svg>`,
  ].join("");
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

export async function readInitialScript(): Promise<{ text: string; from: "selection" | "clipboard" | "empty" }> {
  try {
    const selected = (await getSelectedText()).trim();
    if (selected && !/yapcam\.cc\/remote#/i.test(selected)) {
      return { text: selected, from: "selection" };
    }
  } catch {
    // No active selection in frontmost app.
  }
  try {
    const clip = ((await Clipboard.readText()) || "").trim();
    if (clip && !/yapcam\.cc\/remote#/i.test(clip)) {
      return { text: clip, from: "clipboard" };
    }
  } catch {
    // Clipboard empty or non-text.
  }
  return { text: "", from: "empty" };
}
