/**
 * iMessage handling module for 2FA code detection
 * Provides functionality to fetch and process 2FA codes from iMessage database
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "os";
import { resolve } from "path";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { showFailureToast } from "@raycast/utils";
import { Message, Preferences, SearchType } from "./types";
import { getPreferenceValues } from "@raycast/api";
import { calculateLookBackMinutes, combineMessageText, decodeAttributedBody } from "./utils";
import { FullDiskAccessView } from "./components/FullDiskAccessView";

const run = promisify(execFile);
const DB_PATH = resolve(homedir(), "Library/Messages/chat.db");

// Same candidate check the code search used to run in SQL: at least 3 consecutive digits/capitals
const CODE_CANDIDATE_REGEX = /[0-9A-Z]{3}/;

// Most recent messages in the look back window to decode and filter, bounding the cost of polling every second
const SCAN_LIMIT = 1000;
// Most matching messages to show, applied after filtering so newer unrelated messages can't hide a code
const RESULT_LIMIT = 100;

/**
 * Options for message hook configuration
 */
interface UseMessagesOptions {
  searchText?: string; // Optional text to filter messages
  searchType: SearchType; // Type of search (all or code-only)
  enabled?: boolean; // Whether iMessage source is enabled
}

/**
 * Raw row returned by the SQL query
 * `attributed_body` is hex encoded: the blob contains NUL bytes, and casting it to text
 * truncates it at the first one, before the message body
 */
interface MessageRow {
  guid: string;
  sender: string;
  message_date: string;
  text: string | null;
  attributed_body: string | null;
}

/**
 * Generates the SQL query for fetching messages
 * Applies time-based filtering based on user preferences. Text filtering happens after
 * decoding, since on recent macOS versions most messages only have a body in `attributedBody`
 */
function getQuery(preferences: Preferences) {
  const lookBackUnit = preferences.lookBackUnit;
  const amount = parseInt(preferences.lookBackAmount, 10);
  const lookBackMinutes = calculateLookBackMinutes(lookBackUnit, amount > 0 ? amount : 10);

  // Convert the cutoff to Apple's nanosecond epoch so SQLite can use the date index.
  let query = `
    select
      message.guid,
      ifnull(handle.uncanonicalized_id, chat.chat_identifier) AS sender,
      datetime(message.date / 1000000000 + 978307200, 'unixepoch', 'localtime') AS message_date,
      message.text,
      hex(message.attributedBody) AS attributed_body
    from message
      left join chat_message_join on chat_message_join.message_id = message.ROWID
      left join chat on chat.ROWID = chat_message_join.chat_id
      left join handle on message.handle_id = handle.ROWID
    where message.is_from_me = 0
      and (message.text is not null or message.attributedBody is not null)
      and message.date >= (strftime('%s', 'now') - 978307200 - ${lookBackMinutes} * 60) * 1000000000`;
  if (preferences.ignoreRead) query += " and message.is_read = 0";

  return `${query} \norder by message.date desc limit ${SCAN_LIMIT}`.trim();
}

/**
 * Converts a raw row into a message, decoding the rich text body
 */
function toMessage({ attributed_body, ...row }: MessageRow): Message {
  const text = combineMessageText(row.text, decodeAttributedBody(attributed_body));
  return { ...row, text, displayText: text };
}

// useSQL copies the entire Messages database to a temporary folder on a lock.
// Read in place and retry instead. messageResults returns the Full Disk Access
// screen for both SQLite authorization failures and macOS file access errors.
export async function readMessages(path: string, preferences: Preferences, signal: AbortSignal): Promise<MessageRow[]> {
  const { stdout } = await run(
    "/usr/bin/sqlite3",
    [
      "-batch",
      "-init",
      "/dev/null",
      "-readonly",
      "-json",
      "-cmd",
      ".timeout 750",
      path,
      "PRAGMA temp_store=MEMORY; " + getQuery(preferences),
    ],
    { signal, timeout: 5000, maxBuffer: 16 * 1024 * 1024 }
  );
  return JSON.parse(stdout.trim() || "[]");
}

interface MessageState {
  data: Message[];
  denied: boolean;
}

const empty: MessageState = { data: [], denied: false };

function sameMessage(a: Message, b: Message) {
  return a.guid === b.guid && a.message_date === b.message_date && a.sender === b.sender && a.text === b.text;
}

// Keep the in-flight flag outside React. A timer tick with no visible change
// should never redraw the list, and a slow read should finish before the next.
export function createMessagePoller(
  read: (signal: AbortSignal) => Promise<MessageRow[]>,
  publish: (state: MessageState) => void,
  searchType: SearchType
) {
  const controller = new AbortController();
  const { signal } = controller;
  let previous = empty;
  let reading = false;
  let reportedError = false;

  async function refresh() {
    if (signal.aborted || reading) return;
    reading = true;
    try {
      const rows = await read(signal);
      if (signal.aborted) return;
      reportedError = false;
      const data = rows
        .map(toMessage)
        .filter((m) => m.text && (searchType !== "code" || CODE_CANDIDATE_REGEX.test(m.text)));
      if (
        !previous.denied &&
        data.length === previous.data.length &&
        data.every((m, i) => sameMessage(m, previous.data[i]))
      )
        return;
      previous = { data, denied: false };
      publish(previous);
    } catch (error) {
      if (signal.aborted) return;
      const message = error instanceof Error ? error.message : "";
      const code = (error as NodeJS.ErrnoException)?.code;
      if (
        /authorization denied|unable to open database|operation not permitted|permission denied/i.test(message) ||
        code === "EPERM" ||
        code === "EACCES"
      ) {
        if (previous.denied) return;
        previous = { data: [], denied: true };
        publish(previous);
      } else if (!reportedError && !/database (?:is )?(?:locked|busy)/i.test(message)) {
        // Do not include sqlite's stdout, which may contain private messages.
        reportedError = true;
        void showFailureToast(new Error("The next refresh will try again."), { title: "Could Not Read iMessage" });
      }
    } finally {
      reading = false;
    }
  }

  return { refresh, stop: () => controller.abort() };
}

export function messageResults(state: MessageState, searchText?: string) {
  if (state.denied) return { data: [], permissionView: React.createElement(FullDiskAccessView) };

  const query = searchText?.toLowerCase();
  const matches = query ? state.data.filter((m) => m.text.toLowerCase().includes(query)) : state.data;
  return { data: matches.slice(0, RESULT_LIMIT), permissionView: undefined };
}

export function useMessages({ enabled = true, searchText, searchType }: UseMessagesOptions) {
  const [state, setState] = useState(empty);
  const poller = useRef<ReturnType<typeof createMessagePoller>>();
  useEffect(() => {
    setState(empty);
    if (!enabled) return;
    const preferences = getPreferenceValues<Preferences>();
    const reader = createMessagePoller((signal) => readMessages(DB_PATH, preferences, signal), setState, searchType);
    poller.current = reader;
    void reader.refresh();
    return () => {
      reader.stop();
      poller.current = undefined;
    };
  }, [enabled, searchType]);

  const result = useMemo(() => messageResults(enabled ? state : empty, searchText), [enabled, state, searchText]);
  return { ...result, revalidate: () => poller.current?.refresh() };
}
