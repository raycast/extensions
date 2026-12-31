import { Tool } from '@raycast/api';
import { getItemInfo, hasAuthToken, setTodoProperty, updateTodo, withTokenHint } from '../api';
import type { UpdateTodoParams } from '../types';

type Input = {
  /** ID of the to-do. Get it from get-todos. */
  id: string;
  /** New title. */
  title?: string;
  /** New notes, replacing the old ones. Pass an empty string to clear. */
  notes?: string;
  /** Text to add to the end of the existing notes. */
  appendNotes?: string;
  /** Start: today, tomorrow, evening, anytime, someday or a date (YYYY-MM-DD). */
  when?: string;
  /** Deadline (YYYY-MM-DD). Pass an empty string to remove the deadline. */
  deadline?: string;
  /** Tag names that replace all current tags. Get existing names from get-overview. */
  tags?: string[];
  /** Tag names to add while keeping the current tags. */
  addTags?: string[];
  /** Checklist items that replace the current checklist. */
  checklistItems?: string[];
  /** Set to true to mark the to-do as completed. */
  completed?: boolean;
  /** Set to true to mark the to-do as canceled. */
  canceled?: boolean;
  /** Move the to-do into this project (ID from get-overview). */
  projectId?: string;
  /** Move the to-do into this area (ID from get-overview). */
  areaId?: string;
  /** Move the to-do under this existing heading of its project. */
  heading?: string;
};

// Without the auth token only these changes are possible (they run through Apple Events).
async function updateWithoutToken(input: Input) {
  const { id, title, notes, when, deadline, tags, completed, canceled } = input;
  const needsToken = [
    input.appendNotes,
    input.addTags,
    input.checklistItems,
    input.projectId,
    input.areaId,
    input.heading,
  ].some((value) => value !== undefined);
  const isDate = (value?: string) => value === undefined || /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (needsToken || !isDate(when) || !isDate(deadline) || deadline === '' || when === '' || (completed && canceled)) {
    throw new Error('unauthorized');
  }
  if (title !== undefined) await setTodoProperty(id, 'name', title);
  if (notes !== undefined) await setTodoProperty(id, 'notes', notes);
  if (tags !== undefined) await setTodoProperty(id, 'tagNames', tags.join(', '));
  if (when !== undefined) await setTodoProperty(id, 'activationDate', when);
  if (deadline !== undefined) await setTodoProperty(id, 'dueDate', deadline);
  if (completed) await setTodoProperty(id, 'status', 'completed');
  if (canceled) await setTodoProperty(id, 'status', 'canceled');
}

export default async function (input: Input) {
  await withTokenHint(async () => {
    if (!hasAuthToken()) return updateWithoutToken(input);
    const params: UpdateTodoParams = {
      title: input.title,
      notes: input.notes,
      'append-notes': input.appendNotes,
      when: input.when,
      deadline: input.deadline,
      tags: input.tags?.join(','),
      'add-tags': input.addTags?.join(','),
      'checklist-items': input.checklistItems?.join('\n'),
      completed: input.completed,
      canceled: input.canceled,
      'list-id': input.projectId ?? input.areaId,
      heading: input.heading,
    };
    await updateTodo(input.id, params, true);
  });
  return { updated: input.id };
}

export const confirmation: Tool.Confirmation<Input> = async ({ id }: Input) => {
  const info = await getItemInfo(id);
  return {
    message: info?.type === 'project' ? 'Update this project?' : 'Update this to-do?',
    info: [{ name: info?.type === 'project' ? 'Project' : 'To-Do', value: info?.title ?? id }],
  };
};
