import { api, dashboardLink } from "../lib/api";

/** Open items of the current team's To-Do center. */
export default async function tool() {
  const { items, counts } = await api.todos("pending");
  return {
    needsAttention: counts.needs_attention,
    todos: items
      .filter((todo) => todo.needs_attention)
      .map((todo) => ({
        title: todo.title,
        description: todo.description,
        severity: todo.severity,
        resource: todo.resource?.name,
        link: dashboardLink(todo.cta?.url),
      })),
  };
}
