import { Tool } from "@raycast/api";
import { call } from "../bearing";
import { addParsed } from "../parse";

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

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Add this task to Bearing?",
  info: [
    { name: "Task", value: input.text },
    ...(input.due ? [{ name: "Due", value: [input.due, input.time].filter(Boolean).join(" ") }] : []),
    ...(input.area ? [{ name: "Class or project", value: input.area }] : []),
  ],
});

/** Adds a task to Bearing. */
export default async ({ text, ...set }: Input) => {
  const args = await addParsed(text);
  if (set.area && set.area !== args.area) delete args.sub_project; // a sub-project read from text belongs to the other class
  for (const [k, v] of Object.entries(set)) if (v !== undefined && v !== "") args[k] = v;
  return call("add_task", args);
};
