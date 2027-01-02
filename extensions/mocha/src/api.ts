import { liveTasksEnabled } from "./release";
import { access, forgetIfCurrent } from "./auth";
import { Input, Task, Problem, completePath, todayRange } from "./tasks";

async function request<T>(
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  if (!liveTasksEnabled)
    throw new Problem("Install Mocha from the Raycast Store to use tasks.");
  signal?.throwIfAborted();
  const token = await access();
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(18000);
  let response: Response;
  try {
    response = await fetch("https://api.mocha.day/v1" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        Authorization: "Bearer " + token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (response.ok) return (await response.json()) as T;
  } catch {
    throw new Problem(
      body
        ? "Save unconfirmed. Check your tasks before trying again."
        : "Couldn’t reach Mocha. Try again.",
    );
  }
  await response.body?.cancel();
  if (response.status === 401) {
    await forgetIfCurrent(token);
    throw new Problem("Your sign-in expired. Run the command to reconnect.");
  }
  if (response.status === 403)
    throw new Problem("Check your Mocha task permissions in Connections.");
  if (response.status === 409)
    throw new Problem("Task changed. Refresh before completing it.");
  if (response.status === 429)
    throw new Problem("Too many requests. Try again in a minute.");
  if (response.status >= 500 && body)
    throw new Problem(
      "Save unconfirmed. Check your tasks before trying again.",
    );
  throw new Problem("Mocha couldn’t process this request.");
}

export async function create(input: Input) {
  const result = await request<{ item: Task }>("/tasks", input);
  if (!result?.item?.id)
    throw new Problem(
      "Save unconfirmed. Check your tasks before trying again.",
    );
}
export async function complete(task: Task) {
  const result = await request<{ item: Task }>(completePath(task), {
    expected_revision: task.revision,
  });
  if (!result?.item?.is_completed || result.item.id !== task.id)
    throw new Problem("Refresh to check this task’s status.");
}
export async function list(today: boolean, signal: AbortSignal) {
  const tasks = new Map<string, Task>();
  let offset = 0;
  const range = today ? todayRange(new Date()) : undefined;
  while (true) {
    const params = new URLSearchParams({
      completed: "false",
      limit: "100",
      offset: String(offset),
      ...range,
    });
    const page = await request<{ items: Task[]; next_offset: number | null }>(
      "/tasks?" + params,
      undefined,
      signal,
    );
    for (const task of page.items)
      if (!task.is_completed && !task.is_cancelled) tasks.set(task.id, task);
    if (page.next_offset === null) break;
    if (
      !Number.isSafeInteger(page.next_offset) ||
      page.next_offset <= offset ||
      page.next_offset > 100000
    )
      throw new Problem("Couldn’t load all tasks. Refresh to try again.");
    offset = page.next_offset;
  }
  return [...tasks.values()].sort(
    (a, b) =>
      (a.due_date ?? "~").localeCompare(b.due_date ?? "~") ||
      a.title.localeCompare(b.title),
  );
}
