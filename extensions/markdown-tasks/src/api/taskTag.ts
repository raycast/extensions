/**
 * Optional task tag (e.g. `#task`): when set, only checkboxes containing it are tasks.
 * Set from preferences by getTaskSettings.
 */
let tag = "";
let hide = false;
let tagRegex: RegExp | undefined;
let exactRegex: RegExp | undefined;

// Reserved for Waiting For and Doing: as the task tag, every task would carry it and none could drop it.
const RESERVED = ["#waiting", "#doing"];

export function setTaskTag(value: string, hideInTitles: boolean): void {
  tag = RESERVED.includes(value.trim().toLowerCase()) ? "" : value.trim();
  hide = hideInTitles;
  const literal = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // A whole tag: `#task` and `#task/work` match, `#tasks` doesn't.
  tagRegex = tag ? new RegExp(`(^|\\s)${literal}(?![\\w-])`, "u") : undefined;
  // Only the bare tag is hidden; a nested tag like `#task/work` stays visible.
  exactRegex = tag ? new RegExp(`(^|\\s)${literal}(?=\\s|$)`, "gu") : undefined;
}

/** True when the checkbox text counts as a task: always, unless a tag is set and missing. */
export function hasTaskTag(text: string): boolean {
  return !tagRegex || tagRegex.test(text);
}

/** Adds the tag in front of the title when it's set and missing, so a task never stops being one. */
export function withTaskTag(title: string): string {
  return hasTaskTag(title) ? title : `${tag} ${title}`;
}

/** Title for display and editing: without the tag when hiding is on. */
export function hideTaskTag(title: string): string {
  if (!exactRegex || !hide) return title;
  return title.replace(exactRegex, " ").replace(/\s+/g, " ").trim();
}
