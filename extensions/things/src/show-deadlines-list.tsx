import { getPreferenceValues } from '@raycast/api';

import { executeJxa } from './api-jxa';
import TodoList from './components/TodoList';
import type { Todo } from './types';

// Same local-date helper as api-jxa (not exported from there).
const formatLocalDateJxa = `(d => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
})`;

/**
 * Open to-dos that have a real deadline. Uses JXA across all to-dos (not SQL),
 * skips Trash, and drops Things’ recurring-deadline placeholder (year 4001).
 */
async function loadDeadlineTodos(): Promise<Todo[]> {
  const { thingsAppIdentifier } = getPreferenceValues<Preferences>();
  return executeJxa(
    `
  const things = Application('${thingsAppIdentifier}');
  const trashIds = new Set(things.lists.byId('TMTrashListSource').toDos().map((t) => t.id()));
  const fmt = ${formatLocalDateJxa};

  const todos = things.toDos().reduce((out, todo) => {
    const props = todo.properties();
    if (props.status !== 'open' || !props.dueDate || trashIds.has(props.id)) return out;

    const dueDate = fmt(props.dueDate);
    // Recurring templates expose a placeholder deadline far in the future.
    if (dueDate.startsWith('4001')) return out;

    let areaTags = '';
    const areaRef = props.area;
    let project = null;
    const projectRef = props.project;
    if (projectRef) {
      const projectProps = projectRef.properties();
      let projectArea = null;
      const projectAreaRef = projectProps.area;
      if (projectAreaRef) {
        const areaProps = projectAreaRef.properties();
        projectArea = { id: areaProps.id, name: areaProps.name };
        areaTags = projectAreaRef.tagNames() || '';
      }
      project = {
        id: projectProps.id,
        name: projectProps.name,
        status: projectProps.status,
        notes: projectProps.notes || '',
        tags: projectRef.tagNames(),
        dueDate: projectProps.dueDate ? fmt(projectProps.dueDate) : '',
        activationDate: projectProps.activationDate ? fmt(projectProps.activationDate) : '',
        area: projectArea,
      };
    }

    let area = null;
    if (areaRef && !projectRef) {
      const areaProps = areaRef.properties();
      area = { id: areaProps.id, name: areaProps.name };
      areaTags = areaRef.tagNames() || '';
    }

    out.push({
      id: props.id,
      name: props.name,
      status: props.status,
      notes: props.notes || '',
      tags: todo.tagNames(),
      dueDate,
      activationDate: props.activationDate ? fmt(props.activationDate) : '',
      creationDate: props.creationDate ? props.creationDate.toISOString() : '',
      isProject: props.pcls === 'project',
      areaTags: areaTags || null,
      project,
      area,
    });
    return out;
  }, []);

  todos.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name));
  return todos;
`,
    'Get deadlines',
  );
}

const Command = () => <TodoList commandListName="upcoming" loadTodos={loadDeadlineTodos} groupBy="dueDate" />;

export default Command;
