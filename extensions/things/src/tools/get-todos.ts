import { queryItems } from '../api';
import type { CommandListName } from '../types';

type Input = {
  /**
   * Built-in Things list to read: inbox, today, anytime, upcoming, someday, logbook or trash.
   * today also contains "This Evening" items. inbox/today/anytime/upcoming/someday hold open items,
   * logbook holds completed and canceled items (newest first), trash holds deleted items.
   * Omit to search all open to-dos and projects.
   */
  list?: CommandListName;
  /** Only items in this project. Get the ID from get-overview or from another result's `project.id`. */
  projectId?: string;
  /** Only items in this area (directly or through a project). Get the ID from get-overview. */
  areaId?: string;
  /** Only items with this tag (exact tag name, case and accent insensitive). Get names from get-overview. */
  tag?: string;
  /**
   * Words to look for. Every word must appear in the title, notes, tags, project, heading or area name
   * (case and accent insensitive, any order). Use single keywords, not full sentences.
   */
  query?: string;
  /** Only items with a deadline on or before this date (YYYY-MM-DD). Combine with a past date to find overdue items. */
  deadlineBefore?: string;
  /** Only items completed or canceled on or after this date (YYYY-MM-DD). Use with list "logbook". */
  completedAfter?: string;
  /** Maximum number of items to return (default 50, max 200). `total` always shows how many matched. */
  limit?: number;
};

export default async function (input: Input) {
  return await queryItems(input);
}
