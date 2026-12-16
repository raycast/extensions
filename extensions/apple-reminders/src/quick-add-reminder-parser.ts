import { extractTagsFromText, parseTags } from "./helpers";
import type { Frequency } from "./hooks/useData";
import { formatDueDate } from "./parse-due-date";
import { extractTitleDateAndRecurrence } from "./parse-recurrence";

export type ParsedQuickAddReminder = {
  title: string;
  description?: string;
  listId?: string;
  dueDate?: string;
  notes?: string;
  priority?: string;
  tags?: string[];
  recurrence?: {
    frequency: Frequency;
    interval: number;
    endDate?: string;
  };
  address?: string;
  proximity?: string;
  radius?: number;
};

export type QuickAddList = {
  id: string;
  title: string;
  isDefault?: boolean;
};

export const VALID_FREQUENCIES: readonly Frequency[] = ["daily", "weekdays", "weekends", "weekly", "monthly", "yearly"];

export function isValidFrequency(value: unknown): value is Frequency {
  return typeof value === "string" && (VALID_FREQUENCIES as readonly string[]).includes(value);
}

export function parseAIResponse(response: string): ParsedQuickAddReminder {
  const json = extractFirstJSONObject(response);
  if (!json) {
    throw new Error("Invalid result returned from AI");
  }

  const parsed = JSON.parse(json) as ParsedQuickAddReminder;
  if (!parsed.title || typeof parsed.title !== "string") {
    throw new Error("Invalid result returned from AI");
  }

  const isValidRecurrence =
    parsed.recurrence && typeof parsed.recurrence === "object" && isValidFrequency(parsed.recurrence.frequency);

  if (isValidRecurrence) {
    if (!parsed.dueDate) {
      throw new Error("Recurrence without dueDate");
    }
  } else {
    parsed.recurrence = undefined;
  }

  return parsed;
}

export function resolveQuickAddReminder(
  reminder: ParsedQuickAddReminder,
  inputText: string,
  lists: QuickAddList[],
  now: Date = new Date(),
  defaultListName?: string,
  dateFormatPreference?: string,
): ParsedQuickAddReminder {
  const mentionedList = findListInText(inputText, lists) ?? findListInText(reminder.title, lists);
  let { title } = reminder;
  let listId = reminder.listId || undefined;
  let dueDate = reminder.dueDate || undefined;
  const notes = reminder.notes || undefined;
  const priority = reminder.priority || undefined;
  const address = reminder.address || undefined;
  const proximity = reminder.proximity || undefined;
  const radius = reminder.radius || undefined;

  if (mentionedList) {
    listId = mentionedList.id;
    title = stripListMentions(title, mentionedList);
  }

  if (listId && !lists.some((list) => list.id === listId)) {
    listId = undefined;
  }

  if (!listId && defaultListName?.trim()) {
    const trimmedDefault = defaultListName.trim().toLowerCase();
    const matchedList = lists.find((list) => list.title.trim().toLowerCase() === trimmedDefault);
    if (matchedList) {
      listId = matchedList.id;
    }
  }

  let recurrence =
    reminder.recurrence && typeof reminder.recurrence === "object" && isValidFrequency(reminder.recurrence.frequency)
      ? reminder.recurrence
      : undefined;

  let tagsFromNlpInput: string[] = [];
  if (!dueDate || !recurrence) {
    const inputWithoutList = stripListMentions(inputText, mentionedList);
    const inputTagsResult = extractTagsFromText(inputWithoutList);
    tagsFromNlpInput = inputTagsResult.tags;
    const extracted = extractTitleDateAndRecurrence(inputTagsResult.title, now, dateFormatPreference);
    if (!dueDate && extracted.dueDate) {
      dueDate = formatDueDate(extracted.dueDate);
      title = stripListMentions(extracted.title || title, mentionedList);
    }
    if (!recurrence && extracted.recurrence) {
      recurrence = {
        frequency: extracted.recurrence.frequency,
        interval: extracted.recurrence.interval,
      };
      if (title.includes(extracted.recurrence.matchedText)) {
        title = stripListMentions(
          title.replace(extracted.recurrence.matchedText, " ").replace(/\s+/g, " ").trim() || title,
          mentionedList,
        );
      }
    }
  }

  const extractedTags = extractTagsFromText(title);
  title = extractedTags.title;
  const initialTags = parseTags(reminder.tags);
  const combinedTags = Array.from(new Set([...initialTags, ...tagsFromNlpInput, ...extractedTags.tags]));

  return {
    ...reminder,
    title: title.replace(/\s+/g, " ").trim() || reminder.title.trim(),
    listId,
    dueDate,
    recurrence,
    notes,
    priority,
    address,
    proximity,
    radius,
    tags: combinedTags.length > 0 ? combinedTags : undefined,
  };
}

function extractFirstJSONObject(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? text;
  const start = candidate.indexOf("{");
  if (start === -1) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < candidate.length; index++) {
    const character = candidate[index];

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (character === "\\") {
        escaped = true;
        continue;
      }
      if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      continue;
    }

    if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        return candidate.slice(start, index + 1);
      }
    }
  }

  return null;
}

function findListInText(text: string, lists: QuickAddList[]): QuickAddList | undefined {
  const sortedLists = [...lists].sort((a, b) => b.title.length - a.title.length);

  for (const list of sortedLists) {
    const escapedTitle = escapeRegExp(list.title);
    const patterns = [
      new RegExp(`(?:^|\\s)[#@]${escapedTitle}(?=$|[\\s\\p{P}])`, "iu"),
      new RegExp(`\\bin the ${escapedTitle} list\\b`, "i"),
      new RegExp(`\\bin ${escapedTitle} list\\b`, "i"),
    ];

    if (patterns.some((pattern) => pattern.test(text))) {
      return list;
    }
  }

  return undefined;
}

function stripListMentions(text: string, list?: QuickAddList): string {
  if (!list) {
    return text.replace(/\s+/g, " ").trim();
  }

  const escapedTitle = escapeRegExp(list.title);
  return text
    .replace(new RegExp(`(?:^|\\s)[#@]${escapedTitle}(?=$|[\\s\\p{P}])`, "igu"), " ")
    .replace(new RegExp(`\\bin the ${escapedTitle} list\\b`, "ig"), " ")
    .replace(new RegExp(`\\bin ${escapedTitle} list\\b`, "ig"), " ")
    .replace(/\s+([,;.!?:])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
