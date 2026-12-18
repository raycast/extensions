import { readFileSync } from "fs";
import { confirmedStateFilePath, parseConfirmedStateStore, type ConfirmedStateStore } from "./format";

function createUnreadStore(): ConfirmedStateStore {
  return { listeningMode: null, conversationAwareness: null };
}

export function readConfirmedStateStore(): ConfirmedStateStore {
  try {
    return parseConfirmedStateStore(readFileSync(confirmedStateFilePath(), "utf8")) ?? createUnreadStore();
  } catch {
    return createUnreadStore();
  }
}
