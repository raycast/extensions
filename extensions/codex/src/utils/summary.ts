import { AI, environment } from "@raycast/api";
import { setTimeout as delay } from "node:timers/promises";
import {
  type CodexThread,
  type CodexThreadConversationMessage,
  readThreadConversation,
} from "./app-server";
import { cleanCodexUserMessage } from "./message-cleaning";
import { getCodexSourceDescriptor } from "./display";
import {
  getErrorMessage,
  getProjectName,
  getThreadDisplayTitle,
  tildeifyPath,
} from "./format";

const summaryModel = AI.Model["Google_Gemini_3.6_Flash"];
const titleModel = AI.Model["Google_Gemini_3.5_Flash_Lite"];

const maxTranscriptCharactersPerCall = 200_000;
const rateLimitRetryDelaysMs = [12_000, 30_000];
const maxTitleWords = 5;
const maxTitleLength = 64;
const titleFillerWords = new Set([
  "a",
  "an",
  "and",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);
const titleRules = [
  "Use 3 to 5 words.",
  "Capture the central subject and the specific work, question, decision, or outcome.",
  "Lead with the most distinguishing concept, not automatically the repo or product name.",
  "Include the repo, product, or domain only when it materially disambiguates the thread.",
  "Use an action word when it clarifies the work or state, such as Fix, Remove, Migrate, Compare, Audit, or Design.",
  "Prefer concrete feature names, components, files, commands, identifiers, and failure modes over broad category words.",
  "Reflect the thread's dominant or latest meaningful purpose, not merely its opening request or existing title.",
  "For unresolved work, name the investigation or decision. For completed work, name the concrete result.",
  "Avoid generic words such as thread, chat, conversation, work, task, help, and discussion.",
  "Never begin with Thread, Conversation, Help with, or Summary.",
  "Use sentence case: capitalize only the first word, plus proper nouns, identifiers, package names, and acronyms.",
  "Do not use dates unless the date is essential for distinguishing the thread.",
  "Do not use quotes, Markdown, or trailing punctuation.",
] as const;
const titleExamples = [
  "Search Threads progressive results",
  "Codex usage reset credits",
  "Aside bookmark loading flash",
  "Agent Usage keychain auth",
  "MCP server manager",
] as const;

export type CodexThreadSummary = {
  title: string;
  markdown: string;
};

type PreparedThreadTranscript = {
  chunks: string[];
};

export async function summarizeCodexThread(
  thread: CodexThread,
  signal?: AbortSignal,
): Promise<CodexThreadSummary> {
  ensureAiAccess();

  const preparedTranscript = await prepareThreadTranscript(thread, signal);
  const chunkSummaries =
    preparedTranscript.chunks.length === 1
      ? []
      : await summarizeTranscriptChunks(
          thread,
          preparedTranscript.chunks,
          signal,
        );
  const source =
    preparedTranscript.chunks.length === 1
      ? preparedTranscript.chunks[0]
      : chunkSummaries.join("\n\n---\n\n");
  const rawSummary = await askSummaryAi(
    buildFinalSummaryPrompt(thread, source, preparedTranscript.chunks.length),
    summaryModel,
    signal,
  );
  return parseThreadSummaryResponse(rawSummary, thread);
}

export async function generateCodexThreadTitle(
  thread: CodexThread,
  signal?: AbortSignal,
): Promise<string> {
  ensureAiAccess();

  const preparedTranscript = await prepareThreadTranscript(thread, signal);
  const titleSignals =
    preparedTranscript.chunks.length === 1
      ? []
      : await summarizeTitleSignalChunks(
          thread,
          preparedTranscript.chunks,
          signal,
        );
  const source =
    preparedTranscript.chunks.length === 1
      ? preparedTranscript.chunks[0]
      : titleSignals.join("\n\n---\n\n");
  const rawTitle = await askSummaryAi(
    buildTitlePrompt(thread, source, preparedTranscript.chunks.length),
    titleModel,
    signal,
  );

  return parseThreadTitleResponse(rawTitle, thread);
}

export function buildThreadSummaryDocument(
  thread: CodexThread,
  summary: CodexThreadSummary,
): string {
  const parts = [
    `# ${summary.title}`,
    "",
    summary.markdown.trim(),
    "",
    "```yaml",
    `thread: ${JSON.stringify(thread.id)}`,
    `project: ${JSON.stringify(tildeifyPath(thread.cwd))}`,
    "```",
  ];

  return parts.join("\n");
}

export function ensureAiAccess() {
  if (!environment.canAccess(AI)) {
    throw new Error(
      "Raycast AI is not available for this extension. Enable Raycast AI access and try again.",
    );
  }
}

async function processChunks(
  thread: CodexThread,
  chunks: string[],
  buildPrompt: (
    thread: CodexThread,
    chunk: string,
    index: number,
    total: number,
  ) => string,
  model: AI.Model = summaryModel,
  signal?: AbortSignal,
): Promise<string[]> {
  const total = chunks.length;
  const results: string[] = [];

  for (const [index, chunk] of chunks.entries()) {
    const result = await askSummaryAi(
      buildPrompt(thread, chunk, index + 1, total),
      model,
      signal,
    );
    results.push(result.trim());
  }

  return results;
}

function summarizeTranscriptChunks(
  thread: CodexThread,
  chunks: string[],
  signal?: AbortSignal,
): Promise<string[]> {
  return processChunks(
    thread,
    chunks,
    buildChunkSummaryPrompt,
    summaryModel,
    signal,
  );
}

function summarizeTitleSignalChunks(
  thread: CodexThread,
  chunks: string[],
  signal?: AbortSignal,
): Promise<string[]> {
  return processChunks(
    thread,
    chunks,
    buildTitleSignalChunkPrompt,
    titleModel,
    signal,
  );
}

async function askSummaryAi(
  prompt: string,
  model: AI.Model = summaryModel,
  signal?: AbortSignal,
): Promise<string> {
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted();
    try {
      return await AI.ask(prompt, {
        creativity: "low",
        model,
        signal,
      });
    } catch (error) {
      signal?.throwIfAborted();
      const delayMs = rateLimitRetryDelaysMs[attempt];
      if (!isRaycastAiRateLimitError(error)) {
        throw error;
      }

      if (delayMs === undefined) {
        throw new Error(
          `Raycast AI rate limit after retrying summary request: ${getErrorMessage(error)}`,
        );
      }

      await delay(delayMs, undefined, { signal });
    }
  }
}

function isRaycastAiRateLimitError(error: unknown): boolean {
  const message = getErrorMessage(error);
  return (
    message.includes("HTTP Status: 429") ||
    message.toLowerCase().includes("rate limited")
  );
}

function buildTitleSignalChunkPrompt(
  thread: CodexThread,
  chunk: string,
  chunkNumber: number,
  chunkCount: number,
) {
  return [
    "Extract only the signals needed to name this Codex thread clearly.",
    "Preserve the central subject and the specific work, question, decision, failure, or outcome that distinguishes it.",
    "Treat the repo, product, and existing title as context, not mandatory title prefixes.",
    "Ignore generic assistant phrasing, AGENTS instructions, and implementation noise that would not help someone recognize the thread.",
    "Return concise bullets only. Do not propose a final title yet.",
    "",
    "Thread metadata:",
    buildThreadMetadataBlock(thread),
    "",
    `Transcript chunk ${chunkNumber} of ${chunkCount}:`,
    "```text",
    chunk,
    "```",
  ].join("\n");
}

function buildChunkSummaryPrompt(
  thread: CodexThread,
  chunk: string,
  chunkNumber: number,
  chunkCount: number,
) {
  return [
    "You are summarizing one chunk of a longer Codex coding-agent conversation for later retrieval.",
    "Preserve concrete facts, file paths, repositories, decisions, blockers, commands, and follow-ups.",
    "Emphasize the actual work and outcome, not conversational filler.",
    "Return concise markdown with these exact headings:",
    "### Chunk Outcome",
    "### Concrete Work",
    "### Files, Repos, Commands",
    "### Decisions and Follow-ups",
    "### Title Signals",
    "",
    "Thread metadata:",
    buildThreadMetadataBlock(thread),
    "",
    `Transcript chunk ${chunkNumber} of ${chunkCount}:`,
    "```text",
    chunk,
    "```",
  ].join("\n");
}

function buildTitlePrompt(
  thread: CodexThread,
  source: string,
  chunkCount: number,
) {
  return [
    "Create the canonical title for this Codex thread. The title appears everywhere the thread is shown, so it must let someone immediately recognize and distinguish the conversation.",
    "Return ONLY this plain-text format:",
    "TITLE: <thread title>",
    "",
    "Rules:",
    ...titleRules.map((rule) => `- ${rule}`),
    "",
    "Examples:",
    ...titleExamples.map((example) => `- ${example}`),
    "",
    "Thread metadata:",
    buildThreadMetadataBlock(thread),
    "",
    chunkCount === 1
      ? "Full transcript:"
      : "Title-signal summaries covering the full transcript:",
    "```text",
    source,
    "```",
  ].join("\n");
}

function buildFinalSummaryPrompt(
  thread: CodexThread,
  source: string,
  chunkCount: number,
) {
  return [
    "You distill a Codex coding-agent thread into a structured summary for a searchable Raycast thread browser. A future reader scans dozens of these summaries weeks later to recover the right thread.",
    "",
    "Use the transcript as the primary source of truth. Thread metadata supplies the project, directory, branch, and source; rely on it for orientation, but never claim anything it does not support. Treat the existing title as a hint at intent, not a verdict.",
    "",
    "Optimize each summary for retrieval and triage: within five seconds, the reader should know what the thread did, what it touched, and whether to reopen it.",
    "",
    "Balance these priorities in order:",
    "1. Grounded specificity. Every claim ties to something in the transcript or metadata.",
    "2. Outcome clarity. What changed, was decided, or remains open is unmistakable.",
    "3. Search discoverability. Repos, files, products, commands, and concrete nouns appear verbatim.",
    "4. Brevity. Tight noun phrases over sentences; no filler.",
    "",
    "Return ONLY this plain-text format, with these exact headings in this order:",
    "",
    "TITLE: <semantic thread name>",
    "SUMMARY:",
    "### Outcome",
    "- <what the thread accomplished or decided>",
    "### Work Done",
    "- <specific implementation, audit, research, or artifact work>",
    "### Key Files and Artifacts",
    "- <paths, docs, commands, generated artifacts, or repos that matter>",
    "### Decisions",
    "- <important choices, constraints, or tradeoffs>",
    "### Follow-ups",
    "- <remaining work, blockers, or none noted>",
    "### Search Keywords",
    "- <compact comma-separated retrieval terms>",
    "",
    "Title rules:",
    ...titleRules.map((rule) => `- ${rule}`),
    "",
    "Bullet rules:",
    "- 6 to 18 words per bullet. No multi-sentence bullets.",
    "- Reproduce file paths, commands, package names, function names, and identifiers verbatim. Do not paraphrase them.",
    "- Lead with the concrete object or change, not a generic verb.",
    "- One bullet per distinct fact. Do not restate the same fact under multiple headings.",
    "",
    "Search Keywords rules:",
    "- 6 to 12 lowercase, comma-separated terms on a single bullet.",
    "- Mix repo or product names, file or directory anchors, technical concepts, and the kind of work.",
    "- No duplicates, no quoting.",
    "",
    "If a heading has no grounded content in the transcript or metadata, write exactly:",
    "- None noted",
    "",
    "Hard constraints:",
    "- Do not invent file paths, commands, repos, decisions, or follow-ups not present in the transcript or metadata.",
    "- Do not summarize the agent's chain of thought, system events, AGENTS.md text, skill loads, or other scaffolding noise.",
    "- Do not include user names, dates, or session IDs unless they are central to the work.",
    "- Do not use em dashes anywhere in the output; use commas, colons, semicolons, parentheses, or hyphens.",
    "- Do not wrap the response in code fences. No preamble or postamble outside the prescribed format.",
    "",
    'For exploratory or abandoned threads with no concrete output, still produce every heading; use "- None noted" wherever grounded content is absent. Do not pad with generic statements like "discussed the topic" or "explored options".',
    "",
    "Title examples that work:",
    ...titleExamples.map((example) => `- ${example}`),
    "",
    "Thread metadata:",
    buildThreadMetadataBlock(thread),
    "",
    chunkCount === 1
      ? "Full transcript:"
      : "Per-chunk summaries covering the full transcript:",
    "```text",
    source,
    "```",
  ].join("\n");
}

async function prepareThreadTranscript(
  thread: CodexThread,
  signal?: AbortSignal,
): Promise<PreparedThreadTranscript> {
  const conversation = await readThreadConversation(thread.id, signal);
  const messages = cleanConversationMessages(conversation.messages);

  if (messages.length === 0) {
    throw new Error("No user or agent messages were found in this thread.");
  }

  const chunks = chunkConversationMessages(
    messages,
    maxTranscriptCharactersPerCall,
  );

  return { chunks };
}

function buildThreadMetadataBlock(thread: CodexThread) {
  return [
    `existing_title: ${getThreadDisplayTitle(thread)}`,
    `project: ${getProjectName(thread.cwd)} (${tildeifyPath(thread.cwd)})`,
    `branch: ${thread.gitInfo?.branch ?? "unknown"}`,
    `source: ${getCodexSourceDescriptor(thread).label}`,
  ].join("\n");
}

function cleanConversationMessages(
  messages: CodexThreadConversationMessage[],
): CodexThreadConversationMessage[] {
  return messages
    .map((message) => ({
      ...message,
      text:
        message.role === "user"
          ? cleanCodexUserMessage(message.text, "compact")
          : message.text.trim(),
    }))
    .filter((message) => message.text.length > 0);
}

function chunkConversationMessages(
  messages: CodexThreadConversationMessage[],
  maxChunkCharacters: number,
): string[] {
  const chunks: string[] = [];
  let currentChunk = "";

  messages.forEach((message, index) => {
    const block = formatConversationMessage(message, index + 1);

    if (block.length > maxChunkCharacters) {
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
        currentChunk = "";
      }

      chunks.push(...splitLongBlock(block, maxChunkCharacters));
      return;
    }

    if (
      currentChunk.length > 0 &&
      currentChunk.length + block.length + 2 > maxChunkCharacters
    ) {
      chunks.push(currentChunk.trim());
      currentChunk = "";
    }

    currentChunk = currentChunk ? `${currentChunk}\n\n${block}` : block;
  });

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

function formatConversationMessage(
  message: CodexThreadConversationMessage,
  index: number,
): string {
  const role = message.role === "user" ? "User" : "Agent";
  return `[${index}] ${role}:\n${message.text}`;
}

function splitLongBlock(block: string, maxChunkCharacters: number): string[] {
  const chunks: string[] = [];

  for (let start = 0; start < block.length; start += maxChunkCharacters) {
    chunks.push(block.slice(start, start + maxChunkCharacters).trim());
  }

  return chunks.filter(Boolean);
}

function parseThreadSummaryResponse(
  raw: string,
  thread: CodexThread,
): Pick<CodexThreadSummary, "title" | "markdown"> {
  const response = stripWrappingCodeFence(raw.trim());
  const titleMatch = response.match(/^TITLE:\s*(.+)$/im);
  const summaryMatch = response.match(/^SUMMARY:\s*([\s\S]*)$/im);
  const fallbackTitle = getThreadDisplayTitle(thread);
  const title = sanitizeGeneratedTitle(titleMatch?.[1] ?? fallbackTitle);
  const markdown = (
    summaryMatch?.[1] ?? response.replace(/^TITLE:\s*.+$/im, "")
  ).trim();

  return {
    title,
    markdown: markdown || "- None noted",
  };
}

function parseThreadTitleResponse(raw: string, thread: CodexThread): string {
  const response = stripWrappingCodeFence(raw.trim());
  const titleMatch = response.match(/^TITLE:\s*(.+)$/im);
  return sanitizeGeneratedTitle(
    titleMatch?.[1] ?? (response || getThreadDisplayTitle(thread)),
  );
}

function stripWrappingCodeFence(value: string): string {
  const match = value.match(/^```(?:\w+)?\s*\n([\s\S]*?)\n```$/);
  return match ? match[1].trim() : value;
}

function sanitizeGeneratedTitle(title: string): string {
  const normalizedTitle = title
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/^(?:TITLE|Thread|Codex Thread|Conversation|Summary)\s*:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.]+$/g, "");
  const shortTitle = capTitleWords(moveTrailingProjectToFront(normalizedTitle));

  if (shortTitle.length <= maxTitleLength) {
    return shortTitle || "Untitled Codex Work";
  }

  const truncated = shortTitle
    .slice(0, maxTitleLength)
    .replace(/\s+\S*$/, "")
    .trim();
  return capTitleWords(truncated || shortTitle.slice(0, maxTitleLength).trim());
}

function moveTrailingProjectToFront(title: string): string {
  const match = title.match(/^(.+?)\s+(?:for|in)\s+([A-Z][A-Za-z0-9._-]+)$/);

  if (!match) {
    return title;
  }

  const topic = match[1].trim();
  const project = match[2].trim();

  if (!topic || topic.toLowerCase().startsWith(project.toLowerCase())) {
    return title;
  }

  return `${project} ${topic}`;
}

function capTitleWords(title: string): string {
  const words = title.split(/\s+/).filter(Boolean);

  if (words.length <= maxTitleWords) {
    return title;
  }

  const compactWords = words.filter((word) => {
    const normalizedWord = word
      .toLowerCase()
      .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");

    if (titleFillerWords.has(normalizedWord)) {
      return false;
    }

    return true;
  });
  const candidateWords = compactWords.length >= 3 ? compactWords : words;

  return candidateWords.slice(0, maxTitleWords).join(" ");
}
