export type Priority = "LOW" | "MEDIUM" | "HIGH";

export interface QuickAdd {
  title: string;
  tags: string[];
  priority?: Priority;
  /** Days from today for a date-only due date: 0 = today, 1 = tomorrow. */
  dueInDays?: number;
}

const PRIORITIES: Record<string, Priority> = {
  "!high": "HIGH",
  "!1": "HIGH",
  "!med": "MEDIUM",
  "!2": "MEDIUM",
  "!low": "LOW",
  "!3": "LOW",
};

const DAYS: Record<string, number> = { today: 0, tomorrow: 1 };

/** "Buy milk #home !high tomorrow" → title "Buy milk", tag home, HIGH, due tomorrow. */
export function parseQuickAdd(input: string): QuickAdd {
  const words: string[] = [];
  const tags: string[] = [];
  let priority: Priority | undefined;
  for (const word of input.trim().split(/\s+/).filter(Boolean)) {
    const lower = word.toLowerCase();
    if (word.length > 1 && word.startsWith("#")) {
      if (!tags.includes(word.slice(1))) tags.push(word.slice(1));
    } else if (Object.hasOwn(PRIORITIES, lower)) {
      priority = PRIORITIES[lower];
    } else {
      words.push(word);
    }
  }
  // The date word counts only as the last title word, so "today" mid-title stays in the title.
  const last = words[words.length - 1]?.toLowerCase();
  const dueInDays = last !== undefined && Object.hasOwn(DAYS, last) ? DAYS[last] : undefined;
  if (dueInDays !== undefined) words.pop();
  return { title: words.join(" "), tags, priority, dueInDays };
}
