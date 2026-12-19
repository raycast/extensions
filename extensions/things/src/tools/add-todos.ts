import { Tool } from '@raycast/api';
import { addTodo } from '../api';

type NewTodo = {
  /** Title of the to-do. */
  title: string;
  /** Notes (Markdown is not rendered by Things; plain text). */
  notes?: string;
  /** When to start: today, tomorrow, evening, anytime, someday or a date (YYYY-MM-DD). Omit to put it in the Inbox. */
  when?: string;
  /** Deadline (YYYY-MM-DD). */
  deadline?: string;
  /** Tag names. Tags that do not exist in Things are ignored; get existing names from get-overview. */
  tags?: string[];
  /** Checklist items, in order. */
  checklistItems?: string[];
  /** ID of the project to add the to-do to. Get it from get-overview. */
  projectId?: string;
  /** ID of the area to add the to-do to (ignored when projectId is set). Get it from get-overview. */
  areaId?: string;
  /** Name of a heading that already exists inside the project (only together with projectId). */
  heading?: string;
};

type Input = {
  /** The to-dos to create. Create several in one call instead of calling this tool repeatedly. */
  todos: NewTodo[];
};

export default async function ({ todos }: Input) {
  for (const todo of todos) {
    await addTodo({
      title: todo.title,
      notes: todo.notes,
      when: todo.when,
      deadline: todo.deadline,
      tags: todo.tags?.join(','),
      'checklist-items': todo.checklistItems?.join('\n'),
      'list-id': todo.projectId ?? todo.areaId,
      heading: todo.projectId ? todo.heading : undefined,
    });
  }
  return { added: todos.map((todo) => todo.title) };
}

export const confirmation: Tool.Confirmation<Input> = async ({ todos }: Input) => ({
  message: `Add ${todos.length} to-do${todos.length === 1 ? '' : 's'} to Things?`,
  info: todos.map((todo) => ({ name: 'To-Do', value: todo.title })),
});
