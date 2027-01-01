/**
 * What AI Conversations draws, and so which row Raycast selects (DZG-912, VM walks 12-03 V-F4 and W2-R2).
 *
 * Codex's rows and Claude Code's rows come from two reads that land in either order. When one read's rows were drawn
 * first, Raycast selected one of them and kept it when the other read's rows were drawn above it: the selection sat
 * below the fold, and ⇧⌘P acted on a conversation the person never saw. Asking for the first row (`selectedItemId`)
 * and dropping the ask when Raycast reported another row did not hold: Raycast reported the row it held before it
 * applied the ask (second walk, 16 of 20 opens).
 *
 * So the list never draws a row that another row can later be drawn above. While either read is out, it draws the
 * reading row alone; once both have answered (a failure is an answer: its error row), it draws every row at once, in
 * order. The only rows Raycast can then select are the full list's, and the row it held, the reading row, is gone, so
 * it starts at the top. A re-read (Look Again, Retry, the list after an action) is a look like the first one: the old
 * answers are kept by the reads, but none of their rows is drawn, so the person's row leaves the list rather than sinks.
 * Archives come from a third, much longer look and are drawn last, so their rows never land above another row.
 * Nothing here listens to Raycast's selection events or asks for a row, so their order cannot matter.
 */

/** Each section's rows in their own namespace, so a Codex family and a Claude Code transcript never share an id. */
export const conversationRowId = {
  codex: (id: string) => `codex:${id}`,
  claude: (id: string) => `claude:${id}`,
  archive: (id: string) => `archive:${id}`,
  codexError: "codex:error",
  claudeError: "claude:error",
  archiveError: "archive:error",
} as const;

/** The id of `AskingMintRow`, the row that says Mint is reading. */
const READING_ROW_ID = "asking-mint";

/** One read as `usePromise` holds it: still out (its last answer kept meanwhile), failed, and its answer's rows. */
export type ConversationRead<Row> = { loading: boolean; failed: boolean; rows: Row[] };

/** What the list draws, top to bottom: the reading row, then each section's error row and rows. */
export type ConversationLook<Codex, Claude, Archive> = {
  reading: boolean;
  codexFailed: boolean;
  codex: Codex[];
  claudeFailed: boolean;
  claude: Claude[];
  archivesFailed: boolean;
  archives: Archive[];
};

const answer = <Row>(read: ConversationRead<Row> | undefined) =>
  !read || read.loading
    ? { failed: false, rows: [] as Row[] }
    : { failed: read.failed, rows: read.failed ? [] : read.rows };

/**
 * The look the list draws. `archives` is undefined until the person asks for them. While Codex's or Claude Code's
 * read is out, only the reading row; while only the archives are out, their section is empty, and the reading row is
 * drawn when nothing else is.
 */
export function conversationLook<Codex, Claude, Archive>(
  codex: ConversationRead<Codex>,
  claude: ConversationRead<Claude>,
  archives?: ConversationRead<Archive>,
): ConversationLook<Codex, Claude, Archive> {
  if (codex.loading || claude.loading)
    return {
      reading: true,
      codexFailed: false,
      codex: [],
      claudeFailed: false,
      claude: [],
      archivesFailed: false,
      archives: [],
    };
  const codexAnswer = answer(codex);
  const claudeAnswer = answer(claude);
  const archivesAnswer = answer(archives);
  const listed =
    codexAnswer.failed ||
    codexAnswer.rows.length > 0 ||
    claudeAnswer.failed ||
    claudeAnswer.rows.length > 0 ||
    archivesAnswer.failed ||
    archivesAnswer.rows.length > 0;
  return {
    reading: Boolean(archives?.loading) && !listed,
    codexFailed: codexAnswer.failed,
    codex: codexAnswer.rows,
    claudeFailed: claudeAnswer.failed,
    claude: claudeAnswer.rows,
    archivesFailed: archivesAnswer.failed,
    archives: archivesAnswer.rows,
  };
}

/** The ids of the rows a look draws, in the order the list draws them. */
export function drawnConversationRows<Codex, Claude, Archive>(
  look: ConversationLook<Codex, Claude, Archive>,
  id: { codex: (row: Codex) => string; claude: (row: Claude) => string; archive: (row: Archive) => string },
): string[] {
  return [
    ...(look.reading ? [READING_ROW_ID] : []),
    ...(look.codexFailed ? [conversationRowId.codexError] : []),
    ...look.codex.map(id.codex),
    ...(look.claudeFailed ? [conversationRowId.claudeError] : []),
    ...look.claude.map(id.claude),
    ...(look.archivesFailed ? [conversationRowId.archiveError] : []),
    ...look.archives.map(id.archive),
  ];
}
