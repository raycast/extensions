import { Tool } from '@raycast/api';
import { deleteProject, deleteTodo, getItemInfo } from '../api';

type Input = {
  /** ID of the to-do or project to delete. Get it from get-todos or get-overview. Deleting a project also trashes its to-dos. */
  id: string;
};

export default async function ({ id }: Input) {
  const info = await getItemInfo(id);
  if (!info) throw new Error(`No to-do or project found with ID ${id}.`);
  if (info.type === 'project') await deleteProject(id);
  else await deleteTodo(id);
  return { deleted: info.title };
}

export const confirmation: Tool.Confirmation<Input> = async ({ id }: Input) => {
  const info = await getItemInfo(id);
  return {
    message: info?.type === 'project' ? 'Delete this project and move its to-dos to the trash?' : 'Delete this to-do?',
    info: [{ name: info?.type === 'project' ? 'Project' : 'To-Do', value: info?.title ?? id }],
  };
};
