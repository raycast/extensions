import { Tool } from "@raycast/api";

import { KernError, call } from "../kern";
import { type Context, meansNoSpace } from "../model";

type Input = {
  /**
   * The task: its number ("482" or "#482"), its link, or its id. Search first when you only know its words.
   */
  task: string;
  /**
   * New status: "done" (complete it), "canceled", "todo" (reopen, or take it out of Later) or "later".
   * Later never has a When day: moving a dated task to Later clears it.
   */
  status?: "done" | "canceled" | "todo" | "later";
  /**
   * Only with done or canceled, after asking the user, when Kern says subtasks are still open:
   * "complete" finishes them too, "keep" leaves them open.
   */
  subtasks?: "complete" | "keep";
  /**
   * The day it shows in Today, YYYY-MM-DD, or "none" to clear it. Not the deadline.
   */
  when?: string;
  /**
   * The hard due date, YYYY-MM-DD, or "none" to clear it
   */
  deadline?: string;
  /**
   * "urgent", "high", "medium", "low" or "none"
   */
  priority?: "urgent" | "high" | "medium" | "low" | "none";
  /**
   * Move it to this Space, by name ("No Space" to take it out of its Space)
   */
  space?: string;
  /**
   * Labels to add, by name
   */
  add_labels?: string[];
  /**
   * Labels to remove, by name
   */
  remove_labels?: string[];
};

const clear = (v: string) => (v === "none" ? null : v);

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const task = await call<{ title: string; number?: number }>("get_task", { id: input.task }).catch(() => null);
  return {
    info: [
      { name: "Task", value: task ? `${task.number ? `#${task.number} ` : ""}${task.title}` : input.task },
      { name: "Status", value: input.status },
      {
        name: "Its open subtasks",
        value:
          input.subtasks === "complete" ? `${input.status} too` : input.subtasks === "keep" ? "stay open" : undefined,
      },
      { name: "When", value: input.when },
      { name: "Deadline", value: input.deadline },
      { name: "Priority", value: input.priority },
      { name: "Move to", value: input.space },
      { name: "Add labels", value: input.add_labels?.join(", ") || undefined },
      { name: "Remove labels", value: input.remove_labels?.join(", ") || undefined },
    ],
  };
};

/** Changes one task; each part goes through Kern's own rules, so a refusal comes back in Kern's words. The parts are
 *  separate requests: if one fails, the answer still lists the parts already saved, so nothing is redone or claimed. */
export default async function tool(input: Input) {
  const id = input.task;
  const done: string[] = [];
  try {
    const fields: Record<string, unknown> = {};
    if (input.when !== undefined) fields.when = clear(input.when);
    if (input.deadline !== undefined) fields.deadline = clear(input.deadline);
    if (input.priority !== undefined) fields.priority = clear(input.priority);
    if (Object.keys(fields).length) {
      await call("update_task", { id, ...fields });
      done.push(...Object.keys(fields));
    }
    if (input.space !== undefined) {
      const name = input.space.trim().toLowerCase();
      const ctx = await call<Context>("get_context");
      const space = ctx.spaces.find((s) => s.name.toLowerCase() === name);
      if (!space && !meansNoSpace(name))
        return {
          task: id,
          changed: done,
          error: `No Space called "${input.space}". Spaces: ${ctx.spaces.map((s) => s.name).join(", ")}`,
        };
      await call("move_task", { id, space_id: space?.id ?? null });
      done.push("space");
    }
    if (input.add_labels?.length) {
      await call("add_labels", { id, labels: input.add_labels });
      done.push("labels added");
    }
    if (input.remove_labels?.length) {
      await call("remove_labels", { id, labels: input.remove_labels });
      done.push("labels removed");
    }
    let status: unknown;
    if (input.status) {
      try {
        status = await call("set_status", {
          id,
          status: input.status,
          ...(input.subtasks ? { subtasks: input.subtasks } : {}),
        });
        done.push("status");
      } catch (e) {
        // e.g. open subtasks: Kern's words say what to ask the user
        if (e instanceof KernError) return { task: id, changed: done, status_refused: e.message };
        throw e;
      }
    }
    return { task: id, changed: done, ...(status ? { status } : {}) };
  } catch (e) {
    return { task: id, changed: done, error: e instanceof Error ? e.message : String(e) };
  }
}
