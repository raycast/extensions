import { LocalStorage } from "@raycast/api";
import { randomUUID } from "crypto";
import { Comment, dayKey, Todo } from "./todos";

const KEY = "todos";

export async function loadTodos(): Promise<Todo[]> {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) return [];
  const todos: Todo[] = JSON.parse(raw);
  return todos;
}

// Changes run one at a time and always start from what is stored,
// so quick successive actions can't overwrite each other.
let queue: Promise<unknown> = Promise.resolve();

function change(update: (todos: Todo[]) => Todo[]): Promise<Todo[]> {
  const result = queue.then(async () => {
    const next = update(await loadTodos());
    await LocalStorage.setItem(KEY, JSON.stringify(next));
    return next;
  });
  queue = result.catch(() => undefined);
  return result;
}

function changeOne(id: string, update: (todo: Todo) => Todo): Promise<Todo[]> {
  return change((todos) => todos.map((t) => (t.id === id ? update(t) : t)));
}

function newComment(text: string): Comment {
  return { id: randomUUID(), text: text.trim(), createdAt: new Date().toISOString() };
}

export function addTodo(title: string, comment?: string): Promise<Todo[]> {
  const now = new Date();
  const todo: Todo = {
    id: randomUUID(),
    title: title.trim(),
    day: dayKey(now),
    createdAt: now.toISOString(),
    comments: comment?.trim() ? [newComment(comment)] : [],
  };
  return change((todos) => [...todos, todo]);
}

export function setCompleted(id: string, completed: boolean): Promise<Todo[]> {
  return changeOne(id, (t) => ({ ...t, completedAt: completed ? new Date().toISOString() : undefined }));
}

export function renameTodo(id: string, title: string): Promise<Todo[]> {
  return changeOne(id, (t) => ({ ...t, title: title.trim() }));
}

export function deleteTodo(id: string): Promise<Todo[]> {
  return change((todos) => todos.filter((t) => t.id !== id));
}

export function addComment(id: string, text: string): Promise<Todo[]> {
  return changeOne(id, (t) => ({ ...t, comments: [...t.comments, newComment(text)] }));
}

export function deleteComment(id: string, commentId: string): Promise<Todo[]> {
  return changeOne(id, (t) => ({ ...t, comments: t.comments.filter((c) => c.id !== commentId) }));
}
