import { LocalStorage } from "@raycast/api";
import type { ProjectRecord } from "../models/project-record.js";
import { parseProjectRecords } from "./project-record-parse.js";

export const PROJECT_RECORDS_STORAGE_KEY = "project-records:v1";

export async function loadProjectRecords(): Promise<ProjectRecord[]> {
  const stored = await LocalStorage.getItem<string>(PROJECT_RECORDS_STORAGE_KEY);
  if (stored === undefined) return [];
  if (typeof stored !== "string") {
    throw new Error("Stored project record data is not text. It was left unchanged.");
  }
  return parseProjectRecords(stored, "Stored project record data");
}

export async function saveProjectRecords(records: ProjectRecord[]): Promise<void> {
  await LocalStorage.setItem(PROJECT_RECORDS_STORAGE_KEY, JSON.stringify(records));
}
