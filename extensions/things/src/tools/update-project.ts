import { Tool } from '@raycast/api';
import { getItemInfo, updateProject, withTokenHint } from '../api';
import type { UpdateProjectParams } from '../types';

type Input = {
  /** ID of the project. Get it from get-overview. */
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
  /** Tag names that replace all current tags. */
  tags?: string[];
  /** Tag names to add while keeping the current tags. */
  addTags?: string[];
  /** Move the project into this area (ID from get-overview). */
  areaId?: string;
  /** Set to true to mark the project as completed. */
  completed?: boolean;
  /** Set to true to mark the project as canceled. */
  canceled?: boolean;
};

export default async function (input: Input) {
  const params: UpdateProjectParams = {
    title: input.title,
    notes: input.notes,
    'append-notes': input.appendNotes,
    when: input.when,
    deadline: input.deadline,
    tags: input.tags?.join(','),
    'add-tags': input.addTags?.join(','),
    'area-id': input.areaId,
    completed: input.completed,
    canceled: input.canceled,
  };
  await withTokenHint(() => updateProject(input.id, params, true));
  return { updated: input.id };
}

export const confirmation: Tool.Confirmation<Input> = async ({ id }: Input) => {
  const info = await getItemInfo(id);
  return {
    message: info?.type === 'project' ? 'Update this project?' : 'Update this to-do?',
    info: [{ name: info?.type === 'project' ? 'Project' : 'To-Do', value: info?.title ?? id }],
  };
};
