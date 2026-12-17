import { Tool } from '@raycast/api';
import { addJson, addProject, withTokenHint } from '../api';

type Input = {
  /** Title of the project. */
  title: string;
  /** Notes for the project. */
  notes?: string;
  /** When to start: today, tomorrow, evening, anytime, someday or a date (YYYY-MM-DD). */
  when?: string;
  /** Deadline (YYYY-MM-DD). */
  deadline?: string;
  /** Tag names. Tags that do not exist in Things are ignored; get existing names from get-overview. */
  tags?: string[];
  /** ID of the area to put the project in. Get it from get-overview. */
  areaId?: string;
  /** Titles of to-dos to create directly in the project, in order. */
  todos?: string[];
  /**
   * Headings with the to-dos below each of them. Requires the auth token from the preferences.
   * Use this instead of `todos` when the project needs sections.
   */
  headings?: { title: string; todos?: string[] }[];
};

export default async function (input: Input) {
  const { title, notes, when, deadline, tags, areaId, todos, headings } = input;
  if (headings?.length) {
    const items = [
      ...(todos ?? []).map((todo) => ({ type: 'to-do', attributes: { title: todo } })),
      ...headings.flatMap((heading) => [
        { type: 'heading', attributes: { title: heading.title } },
        ...(heading.todos ?? []).map((todo) => ({ type: 'to-do', attributes: { title: todo } })),
      ]),
    ];
    await withTokenHint(() =>
      addJson([
        {
          type: 'project',
          attributes: { title, notes, when, deadline, tags, 'area-id': areaId, items },
        },
      ]),
    );
  } else {
    await addProject({
      title,
      notes,
      when,
      deadline,
      tags: tags?.join(','),
      'area-id': areaId,
      'to-dos': todos?.join('\n'),
    });
  }
  return { added: title };
}

export const confirmation: Tool.Confirmation<Input> = async ({ title }: Input) => ({
  message: 'Add this project to Things?',
  info: [{ name: 'Project', value: title }],
});
