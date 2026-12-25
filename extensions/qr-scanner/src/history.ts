import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { randomUUID } from "crypto";
import { HISTORY_KEY } from "./constants";
import type { Entry, QrCode, SaveState } from "./types";

export const loadHistory = async (): Promise<Entry[]> =>
  JSON.parse((await LocalStorage.getItem<string>(HISTORY_KEY)) ?? "[]");

const writeHistory = (entries: Entry[]) => LocalStorage.setItem(HISTORY_KEY, JSON.stringify(entries));

export const deleteEntry = async (id: string) => writeHistory((await loadHistory()).filter((entry) => entry.id !== id));

export const saveCodes = async (codes: QrCode[]): Promise<Entry[]> => {
  const { historySize, keep2fa } = getPreferenceValues<ExtensionPreferences>();
  const limit = Number(historySize);
  const scannedAt = new Date().toISOString();
  const stateOf = (code: QrCode): SaveState =>
    limit === 0 ? "history-off" : code.type === "otp" && !keep2fa ? "otp-off" : "saved";
  const entries = codes.map((code): Entry => ({ ...code, id: randomUUID(), scannedAt, saveState: stateOf(code) }));
  const toSave = entries.filter((entry) => entry.saveState === "saved");
  if (toSave.length === 0) return entries;
  try {
    await writeHistory([...toSave, ...(await loadHistory())].slice(0, limit));
    return entries;
  } catch {
    return entries.map((entry): Entry => (entry.saveState === "saved" ? { ...entry, saveState: "failed" } : entry));
  }
};
