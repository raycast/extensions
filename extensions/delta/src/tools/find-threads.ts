import { extractKeywords, parseDeltaDate } from "../lib/cli";
import { listThreads } from "../lib/delta";
import {
  getLastActivity,
  getThreadDeeplink,
  getThreadTitle,
  pickThreadsForQuestion,
  sortThreadsByActivity,
} from "../lib/threads";

type Input = {
  /**
   * Topic words to look for in thread titles, summaries, keywords, goals and projects: a project,
   * feature, error message or file name, in the language the threads are written in (the user
   * writes in English and Russian). A thread matches when it mentions any of the words, so pass
   * 1 to 4 distinctive words rather than a whole sentence. Leave empty to list the most recent
   * threads, for example for "what did I work on lately".
   */
  query?: string;
  /**
   * Only return threads worked in on or after this moment, however long ago they were created, as
   * an ISO 8601 date or date-time such as "2026-11-09". Use it for questions about a period like
   * "this week" or "since Monday".
   */
  activeAfter?: string;
  /** Also return archived threads. Defaults to false; set it when the user asks about old or archived work. */
  includeArchived?: boolean;
  /** Maximum number of threads to return, from 1 to 25. Defaults to 10. */
  limit?: number;
};

/**
 * Finds the user's Delta threads (conversations with coding agents) by topic, or lists the most
 * recent ones, last active first when no query is given. Returns each thread's ID, title, summary,
 * keywords, projects, creation and last activity times and a link. Summaries are short; call
 * `read-thread` with an ID for what was actually said and done.
 */
export default async function findThreads(input: Input) {
  const limit = Math.min(Math.max(Math.round(input.limit ?? 10), 1), 25);
  const keywords = input.query ? extractKeywords(input.query) : [];
  const activeAfter = input.activeAfter ? new Date(input.activeAfter) : undefined;
  if (activeAfter && Number.isNaN(activeAfter.getTime())) {
    throw new Error(`activeAfter must be an ISO 8601 date such as 2026-11-09, not "${input.activeAfter}"`);
  }

  // Matched here rather than with Delta's `thread search`, which only finds whole words.
  // Best matches first; filters apply afterwards, so every match is kept until then.
  // Without activity dates, a period would miss older threads worked on in it and "most recent" would
  // be wrong, so those fail rather than answer incompletely. A topic search doesn't depend on them.
  const allThreads = await listThreads({ requireActivity: !!activeAfter || keywords.length === 0 });
  const candidates =
    keywords.length > 0 ? pickThreadsForQuestion(allThreads, keywords, Infinity) : sortThreadsByActivity(allThreads);

  const threads = candidates
    .map((thread) => ({ thread, activeAt: parseDeltaDate(getLastActivity(thread)) }))
    .filter(({ thread }) => input.includeArchived || !thread.archived)
    .filter(({ activeAt }) => !activeAfter || (activeAt !== undefined && activeAt >= activeAfter))
    .slice(0, limit)
    .map(({ thread, activeAt }) => ({
      id: thread.id,
      title: getThreadTitle(thread),
      generatedTitle: thread.generated_title ?? undefined,
      summary: thread.summary ?? undefined,
      keywords: thread.keywords,
      projects: thread.repositories,
      createdAt: parseDeltaDate(thread.created_at_utc)?.toISOString(),
      // Left out when unknown or nothing was sent, rather than passing off the creation date as activity.
      lastActiveAt: thread.last_submitted_at_utc ? activeAt?.toISOString() : undefined,
      archived: thread.archived,
      link: getThreadDeeplink(thread),
    }));

  return {
    threads,
    note:
      input.query && keywords.length === 0
        ? "The query had no distinctive words, so these are the most recent threads instead of matches."
        : threads.length === 0
          ? "No threads matched. Try fewer or different words, another language, or includeArchived."
          : undefined,
  };
}
