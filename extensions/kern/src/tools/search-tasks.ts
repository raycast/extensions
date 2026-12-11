import { call } from "../kern";
import { type Context, type Task, meansNoSpace } from "../model";

type Input = {
  /**
   * Words to look for in the title, notes and original wording. Leave out to filter by the other fields only.
   */
  query?: string;
  /**
   * Only tasks in this Space, by its name ("No Space" for tasks without one)
   */
  space?: string;
  /**
   * Only tasks with this label, by its name
   */
  label?: string;
  /**
   * true to search finished tasks (done and canceled) instead of open ones
   */
  finished?: boolean;
};

/** Finds Kern tasks by words and filters. */
export default async function tool(input: Input) {
  const args: Record<string, unknown> = {
    status: input.finished ? ["done", "canceled"] : ["todo", "later"],
    limit: 50,
  };
  if (input.query?.trim()) args.query = input.query.trim();
  if (input.label?.trim()) args.label = input.label.trim();
  if (input.space?.trim()) {
    const name = input.space.trim().toLowerCase();
    const ctx = await call<Context>("get_context");
    const space = ctx.spaces.find((s) => s.name.toLowerCase() === name);
    if (!space && !meansNoSpace(name))
      return { error: `No Space called "${input.space}". Spaces: ${ctx.spaces.map((s) => s.name).join(", ")}` };
    args.space_id = space?.id ?? null;
  }
  return call<Task[]>("search_tasks", args);
}
