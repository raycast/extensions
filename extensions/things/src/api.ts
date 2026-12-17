import { exec } from 'child_process';
import { promisify } from 'util';

import { showToast, Toast, getPreferenceValues, openExtensionPreferences } from '@raycast/api';
import queryString from 'query-string';
import type {
  CommandListName,
  Todo,
  AddTodoParams,
  UpdateTodoParams,
  AddProjectParams,
  UpdateProjectParams,
  AiItemDetails,
  AiItemList,
  AiOverview,
  CollectionMap,
} from './types';
import { buildAiDetails, buildAiItemList, buildAiOverview, type AiFilter } from './ai-items';

export { ThingsError } from './api-jxa';

import {
  getListTodosFromDB,
  getCollectionsFromDB,
  getQuickFindDataFromDB,
  getOverviewFromDB,
  queryItemDetailsSQL,
  queryItemsSQL,
} from './api-sql';

import {
  getListTodosViaJXA,
  getOpenTodosViaJXA,
  getTodosByIdViaJXA,
  getOpenTodoCountsViaJXA,
  getCollectionsJxa,
  getQuickFindDataJXA,
  executeJxa,
  escapeJxa,
} from './api-jxa';

const preferences = getPreferenceValues<Preferences>();

export type QueryItemsOptions = AiFilter & { list?: CommandListName; limit?: number };

/** Items for the AI tools: one shape on both data sources, filtered and limited. */
export async function queryItems(opts: QueryItemsOptions = {}): Promise<AiItemList> {
  if (preferences.useUnofficialApi) {
    return queryItemsSQL(opts);
  }
  const { list, limit, ...filter } = opts;
  const todos = list
    ? await getListTodosViaJXA(preferences.thingsAppIdentifier, list)
    : await getOpenTodosViaJXA(preferences.thingsAppIdentifier);
  return buildAiItemList(todos, { requested: list, filter, limit });
}

export async function getItemDetails(ids: string[]): Promise<AiItemDetails[]> {
  if (preferences.useUnofficialApi) {
    return queryItemDetailsSQL(ids);
  }
  const todos = await getTodosByIdViaJXA(preferences.thingsAppIdentifier, ids);
  const counts = await getOpenTodoCountsViaJXA(
    preferences.thingsAppIdentifier,
    todos.filter((todo) => todo.isProject).map((todo) => todo.id),
  );
  return todos.map((todo) => buildAiDetails(todo, { openTodos: counts[todo.id] }));
}

export async function getOverview(): Promise<AiOverview> {
  if (preferences.useUnofficialApi) {
    return getOverviewFromDB();
  }
  const { projects, areas, tags } = await getCollectionsJxa(
    preferences.thingsAppIdentifier,
    'projects',
    'areas',
    'tags',
  );
  return buildAiOverview({
    tags,
    areas,
    projects: projects.map((p) => ({ ...p, areaId: p.area?.id })),
  });
}

export const getListTodos = async (commandListName: CommandListName, { background = false } = {}): Promise<Todo[]> => {
  return preferences.useUnofficialApi
    ? getListTodosFromDB(commandListName)
    : getListTodosViaJXA(preferences.thingsAppIdentifier, commandListName, background);
};

export async function getCollections<K extends keyof CollectionMap>(...keys: K[]): Promise<Pick<CollectionMap, K>> {
  if (preferences.useUnofficialApi) {
    return getCollectionsFromDB(...keys);
  }
  return getCollectionsJxa(preferences.thingsAppIdentifier, ...keys);
}

export const getQuickFindData = () => {
  if (preferences.useUnofficialApi) {
    return getQuickFindDataFromDB();
  }
  return getQuickFindDataJXA(preferences.thingsAppIdentifier);
};

export const getTodoName = (todoId: string) =>
  executeJxa(
    `
  const things = Application('${preferences.thingsAppIdentifier}');
  const todo = things.toDos.byId('${escapeJxa(todoId)}')

  return todo.name();
`,
    'Get todo name',
  );

export const getProjectName = (projectId: string) =>
  executeJxa(
    `
  const things = Application('${preferences.thingsAppIdentifier}');
  const project = things.projects.byId('${escapeJxa(projectId)}')

  return project.name();
`,
    'Get project name',
  );

// Properties the set-todo-property AI tool exposes. `status` is intentionally absent:
// completing or canceling a to-do goes through update-todo (see the tool description).
// Spelled out rather than derived (indexed-access or Exclude) because Raycast's AI-tool
// schema extractor only resolves a plain literal union into an enum.
export type SettableTodoProperty =
  'dueDate' | 'activationDate' | 'completionDate' | 'cancellationDate' | 'name' | 'notes' | 'tagNames';

// setTodoProperty also writes `status` for the complete/cancel list and menu-bar actions.
export type WritableTodoProperty = SettableTodoProperty | 'status';

const DATE_PROPERTIES = [
  'dueDate',
  'activationDate',
  'completionDate',
  'cancellationDate',
] as const satisfies readonly WritableTodoProperty[];

export const setTodoProperty = (todoId: string, key: WritableTodoProperty, value: string) => {
  // Date keys must be passed as JS Date objects in JXA — plain strings crash Things.
  // Use the local-time constructor (y, m-1, d) instead of new Date('YYYY-MM-DD') which
  // parses as UTC midnight and shifts the date by one day in negative-offset timezones.
  let valueExpr: string;
  if ((DATE_PROPERTIES as readonly string[]).includes(key)) {
    const [y, m, d] = value.split('-').map(Number);
    valueExpr = `new Date(${y}, ${m - 1}, ${d})`;
  } else {
    valueExpr = `'${escapeJxa(value)}'`;
  }
  // Things silently ignores status writes on a repeating to-do's template, so a
  // status write reads the value back and throws when it did not take.
  const verifyStatus =
    key === 'status'
      ? `
  if (todo.status() !== ${valueExpr}) {
    throw new Error("Things ignored the status change. If this is a repeating to-do, complete or cancel its scheduled occurrence instead.");
  }`
      : '';
  return executeJxa(
    `
  const things = Application('${preferences.thingsAppIdentifier}');
  const todo = things.toDos.byId('${escapeJxa(todoId)}');
  todo.${key} = ${valueExpr};${verifyStatus}
`,
    'Set todo property',
  );
};

export const deleteTodo = (todoId: string) =>
  executeJxa(
    `
  const things = Application('${preferences.thingsAppIdentifier}');
  things.delete(things.toDos.byId('${escapeJxa(todoId)}'));
`,
    'Delete todo',
  );

export const deleteProject = (projectId: string) =>
  executeJxa(
    `
  const things = Application('${preferences.thingsAppIdentifier}');
  things.delete(things.projects.byId('${escapeJxa(projectId)}'));
`,
    'Delete project',
  );

async function silentlyOpenThingsURL(url: string) {
  const asyncExec = promisify(exec);
  await asyncExec(`open -g "${url}"`);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function generateQueryString(params: Record<string, any>, allowEmpty = false): string {
  return queryString.stringify(params, {
    skipNull: true,
    skipEmptyString: !allowEmpty,
  });
}

/** `allowEmpty` keeps empty values so an AI tool can clear a field (for example `deadline: ''`). */
export async function updateTodo(id: string, todoParams: UpdateTodoParams, allowEmpty = false) {
  const { authToken } = getPreferenceValues<Preferences>();

  if (!authToken) throw new Error('unauthorized');

  await silentlyOpenThingsURL(
    `things:///update?${generateQueryString(
      {
        'auth-token': authToken,
        id,
        ...todoParams,
      },
      allowEmpty,
    )}`,
  );
}

export async function updateProject(id: string, projectParams: UpdateProjectParams, allowEmpty = false) {
  const { authToken } = getPreferenceValues<Preferences>();

  if (!authToken) throw new Error('unauthorized');

  await silentlyOpenThingsURL(
    `things:///update-project?${generateQueryString(
      {
        'auth-token': authToken,
        id,
        ...projectParams,
      },
      allowEmpty,
    )}`,
  );
}

export async function addTodo(todoParams: AddTodoParams) {
  await silentlyOpenThingsURL(`things:///add?${generateQueryString(todoParams)}`);
}

export async function addProject(projectParams: AddProjectParams) {
  await silentlyOpenThingsURL(`things:///add-project?${generateQueryString(projectParams)}`);
}

/** Add a JSON payload via the things:///json URL scheme (requires auth token). */
export async function addJson(jsonData: unknown[]): Promise<void> {
  const { authToken } = getPreferenceValues<Preferences>();
  if (!authToken) throw new Error('unauthorized');
  const encoded = encodeURIComponent(JSON.stringify(jsonData));
  await silentlyOpenThingsURL(`things:///json?auth-token=${encodeURIComponent(authToken)}&data=${encoded}`);
}

export const TOKEN_ERROR_MESSAGE =
  'The Things auth token is missing. Ask the user to add it in the extension preferences (Things → Settings → General → Enable Things URLs → Manage).';

/** Turn the internal 'unauthorized' error into a message the AI can relay to the user. */
export async function withTokenHint<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && error.message === 'unauthorized') throw new Error(TOKEN_ERROR_MESSAGE);
    throw error;
  }
}

export const hasAuthToken = () => Boolean(preferences.authToken);

/** Find out whether an ID belongs to a to-do or a project, and its title. */
export async function getItemInfo(id: string): Promise<{ type: 'to-do' | 'project'; title: string } | undefined> {
  const [item] = await getItemDetails([id]);
  return item ? { type: item.type, title: item.title } : undefined;
}

export async function handleError(error: unknown, title?: string) {
  if (error instanceof Error && error.message === 'unauthorized') {
    await showToast({
      style: Toast.Style.Failure,
      title: 'This action needs an authentication token.',
      message: `Please set it in the extension preferences.\nYou can find your unique token in Things' settings. go to Things → Settings → General → Enable Things URLs → Manage`,
      primaryAction: {
        title: 'Open Extension Preferences',
        onAction(toast) {
          openExtensionPreferences();
          toast.hide();
        },
      },
    });
    return;
  }

  await showToast({
    style: Toast.Style.Failure,
    title: title ?? 'Something went wrong',
    message: error instanceof Error ? error.message : String(error),
  });
}
