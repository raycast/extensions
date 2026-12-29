import { Tool } from "@raycast/api";
import { call, key, priorities } from "../bearing";
import { addParsed, parse } from "../parse";

type Input = {
  /** The task in plain words, as the user said it, like "Biology essay due next Friday p1". Bearing reads the date, priority and class out of it. */
  text: string;
  /** Due date as YYYY-MM-DD, if you can tell it from what the user said. Overrides the date read from text. */
  due?: string;
  /** Time it is due, as 24-hour HH:MM, if the user gave one. Overrides the time read from text. */
  time?: string;
  /** 4 urgent, 3 high, 2 medium, 1 normal. Overrides the priority read from text. */
  priority?: number;
  /** Class or project name, exactly as get-today or find-tasks show it. Overrides the one read from text. */
  area?: string;
  /** Extra details for the task. */
  notes?: string;
};

/** What gets saved: the task read from text, with the given fields on top. */
const toSave = async ({ text, ...set }: Input) => {
  const args = await addParsed(text);
  if (set.area && set.area !== args.area) delete args.sub_project; // a sub-project read from text belongs to the other class
  for (const [k, v] of Object.entries(set)) if (v !== undefined && v !== "") args[k] = v;
  if (args.time && !args.due) {
    // A time alone means its next occurrence, unless the task repeats ("gym every Monday").
    const { due } = parse(`${text} at ${args.time}`);
    if (due) args.due = key(due);
  }
  return args;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const t = await toSave(input);
  const info: [string, unknown][] = [
    ["Task", t.title],
    ["Due", [t.due, t.time].filter(Boolean).join(" ")],
    ["Priority", priorities.find((p) => p.value === t.priority)?.title ?? t.priority],
    ["Class or project", [t.area, t.sub_project].filter(Boolean).join(" › ")],
    ["Notes", t.notes],
  ];
  return {
    message: "Add this task to Bearing?",
    info: info.filter(([, value]) => value).map(([name, value]) => ({ name, value: String(value) })),
  };
};

/** Adds a task to Bearing. */
export default async (input: Input) => call("add_task", await toSave(input));
