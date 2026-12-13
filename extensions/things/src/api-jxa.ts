import { runAppleScript } from '@raycast/utils';
import type { CommandListName, Todo, CollectionMap, QuickFindData } from './types';
import { organizeLists } from './helpers';

export class ThingsError extends Error {
  constructor(
    message: string,
    public readonly type: 'APP_NOT_FOUND' | 'PERMISSION_DENIED' | 'EXECUTION_ERROR' | 'UNKNOWN_ERROR',
    public readonly originalError?: string,
    public readonly operation?: string,
  ) {
    super(operation ? `${operation}: ${message}` : message);
    this.name = 'ThingsError';
  }
}

export const executeJxa = async (script: string, operation?: string, timeout = 60_000) => {
  try {
    // JSON.stringify runs inside JXA itself (rather than relying on osascript's own
    // object serialization) so undefined-valued keys are dropped per the JSON spec,
    // instead of leaking as a literal `undefined` token that a naive string-replace
    // could mistake for one occurring inside user-authored text (name/notes).
    const result = await runAppleScript(`JSON.stringify((function(){${script}})())`, {
      language: 'JavaScript',
      timeout,
    });

    // Some calls only update data and don't return anything
    if (!result) {
      return;
    }

    return JSON.parse(result);
  } catch (err: unknown) {
    const errorMessage = typeof err === 'string' ? err : err instanceof Error ? err.message : String(err);
    const message = errorMessage.replace('execution error: Error: ', '');

    if (message.match(/Application can't be found/i)) {
      throw new ThingsError(
        'Things application not found. Please make sure Things is installed and running.',
        'APP_NOT_FOUND',
        message,
        operation,
      );
      // https://developer.apple.com/documentation/coreservices/1527221-anonymous/erraeeventnotpermitted
    } else if (
      message.match(/not allowed assistive access/i) ||
      message.match(/permission/i) ||
      message.match(/-1743/)
    ) {
      throw new ThingsError(
        'Permission denied. Please grant Raycast access to Things in System Settings > Privacy & Security > Automation > Raycast > Things.',
        'PERMISSION_DENIED',
        message,
        operation,
      );
    } else if (message.match(/doesn't understand/i) || message.match(/can't get/i)) {
      throw new ThingsError(
        'Things automation interface error. This might be due to a Things version incompatibility or the app not being ready.',
        'EXECUTION_ERROR',
        message,
        operation,
      );
    } else if (message.match(/timed out/i)) {
      throw new ThingsError(
        'Command timed out. Things may be unresponsive or not running.',
        'EXECUTION_ERROR',
        message,
        operation,
      );
    } else {
      throw new ThingsError(`Unexpected error: ${message}`, 'UNKNOWN_ERROR', message, operation);
    }
  }
};

const commandListNameToListIdMapping: Record<CommandListName, string> = {
  inbox: 'TMInboxListSource',
  today: 'TMTodayListSource',
  anytime: 'TMNextListSource',
  upcoming: 'TMCalendarListSource',
  someday: 'TMSomedayListSource',
  logbook: 'TMLogbookListSource',
  trash: 'TMTrashListSource',
};

export function escapeJxa(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// Formats a JXA Date (local midnight) as `YYYY-MM-DD` without the UTC shift toISOString() causes.
const formatLocalDateJxa = `(d => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
})`;

// JXA map templates — reusable across individual and combined queries
const mapTagJxa = `tag => tag.name()`;

const mapTagWithHierarchyJxa = `tag => {
  const props = tag.properties();
  const parentRef = props.parentTag;
  return {
    name: props.name,
    parent: parentRef ? parentRef.name() : null
  };
}`;

const mapProjectJxa = `project => {
  const props = project.properties();
  const areaRef = props.area;
  let area = null;
  if (areaRef) {
    const areaProps = areaRef.properties();
    area = { id: areaProps.id, name: areaProps.name, tags: areaRef.tagNames() };
  }
  return {
    id: props.id,
    name: props.name,
    status: props.status,
    notes: props.notes || '',
    tags: project.tagNames(),
    dueDate: props.dueDate ? ${formatLocalDateJxa}(props.dueDate) : '',
    activationDate: props.activationDate ? ${formatLocalDateJxa}(props.activationDate) : '',
    area
  };
}`;

const mapAreaJxa = `area => {
  const props = area.properties();
  return {
    id: props.id,
    name: props.name,
    tags: area.tagNames()
  };
}`;

// Run in the same osascript process as the read so macOS checks the same sender.
const checkBackgroundAutomation = `
  ObjC.import('CoreServices');
  ObjC.import('AppKit');
  ObjC.bindFunction('AEDeterminePermissionToAutomateTarget', ['int', ['void *', 'unsigned int', 'unsigned int', 'bool']]);
  const target = $.NSAppleEventDescriptor.descriptorWithBundleIdentifier(appId);
  const anyEvent = 0x2a2a2a2a; // kAEWildCard ('****')
  const status = $.AEDeterminePermissionToAutomateTarget(target.aeDesc, anyEvent, anyEvent, false);
  if (status === -600) throw new Error("Application can't be found among running apps");
  if (status === -1743 || status === -1744) throw new Error('Automation permission required');
  if (status !== 0) throw new Error('Automation preflight failed (' + status + ')');
`;

/**
 * Run a JXA snippet that defines `todos` (an array of Things to-do specifiers) and map each
 * one to the UI `Todo` shape.
 */
const mapTodosViaJxa = (
  appId: string,
  todosSource: string,
  operation: string,
  background = false,
  timeout?: number,
): Promise<Todo[]> => {
  return executeJxa(
    `
  const appId = ${JSON.stringify(appId)};
  ${background ? checkBackgroundAutomation : ''}
  const things = Application(appId);
  ${todosSource}

  return todos.map(todo => {
    const props = todo.properties();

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
        dueDate: projectProps.dueDate ? ${formatLocalDateJxa}(projectProps.dueDate) : '',
        activationDate: projectProps.activationDate ? ${formatLocalDateJxa}(projectProps.activationDate) : '',
        area: projectArea,
      };
    }

    let area = null;
    if (areaRef && !projectRef) {
      const areaProps = areaRef.properties();
      area = { id: areaProps.id, name: areaProps.name };
      areaTags = areaRef.tagNames() || '';
    }

    return {
      id: props.id,
      name: props.name,
      status: props.status,
      notes: props.notes || '',
      tags: todo.tagNames(),
      dueDate: props.dueDate ? ${formatLocalDateJxa}(props.dueDate) : '',
      activationDate: props.activationDate ? ${formatLocalDateJxa}(props.activationDate) : '',
      creationDate: props.creationDate ? props.creationDate.toISOString() : '',
      completionDate: props.completionDate ? ${formatLocalDateJxa}(props.completionDate) : undefined,
      isProject: props.pcls === "project",
      areaTags: areaTags || null,
      project,
      area,
    };
  });
`,
    operation,
    timeout,
  );
};

/**
 * Run a JXA snippet that defines `collection` (an unevaluated to-do collection specifier) and map
 * it to the UI `Todo` shape. Each property is read for the whole collection in one Apple Event
 * instead of one event per to-do, which is far faster for large lists.
 */
const mapCollectionViaJxa = (
  appId: string,
  collectionSource: string,
  operation: string,
  {
    onlyOpen = false,
    background = false,
    timeout,
  }: { onlyOpen?: boolean; background?: boolean; timeout?: number } = {},
): Promise<Todo[]> =>
  executeJxa(
    `
  const appId = ${JSON.stringify(appId)};
  ${background ? checkBackgroundAutomation : ''}
  const things = Application(appId);
  const collection = ${collectionSource};
  const fmt = ${formatLocalDateJxa};

  const ids = collection.id();
  if (!ids.length) return [];
  const names = collection.name();
  const statuses = collection.status();
  const notes = collection.notes();
  const tags = collection.tagNames();
  const dueDates = collection.dueDate();
  const activationDates = collection.activationDate();
  const creationDates = collection.creationDate();
  const completionDates = collection.completionDate();
  const projectIds = collection.project.id();
  const projectNames = collection.project.name();
  const projectStatuses = collection.project.status();
  const projectNotes = collection.project.notes();
  const projectTags = collection.project.tagNames();
  const projectDueDates = collection.project.dueDate();
  const projectActivationDates = collection.project.activationDate();
  const projectAreaIds = collection.project.area.id();
  const projectAreaNames = collection.project.area.name();
  const projectAreaTags = collection.project.area.tagNames();
  const areaIds = collection.area.id();
  const areaNames = collection.area.name();
  const areaTags = collection.area.tagNames();
  const projectIdSet = new Set(things.projects.id());

  const todos = [];
  for (let i = 0; i < ids.length; i++) {
    ${onlyOpen ? `if (statuses[i] !== 'open') continue;` : ''}
    let project = null;
    let area = null;
    let tagsOfArea = '';
    if (projectIds[i]) {
      let projectArea = null;
      if (projectAreaIds[i]) {
        projectArea = { id: projectAreaIds[i], name: projectAreaNames[i] };
        tagsOfArea = projectAreaTags[i] || '';
      }
      project = {
        id: projectIds[i],
        name: projectNames[i],
        status: projectStatuses[i],
        notes: projectNotes[i] || '',
        tags: projectTags[i],
        dueDate: projectDueDates[i] ? fmt(projectDueDates[i]) : '',
        activationDate: projectActivationDates[i] ? fmt(projectActivationDates[i]) : '',
        area: projectArea,
      };
    } else if (areaIds[i]) {
      area = { id: areaIds[i], name: areaNames[i] };
      tagsOfArea = areaTags[i] || '';
    }
    todos.push({
      id: ids[i],
      name: names[i],
      status: statuses[i],
      notes: notes[i] || '',
      tags: tags[i],
      dueDate: dueDates[i] ? fmt(dueDates[i]) : '',
      activationDate: activationDates[i] ? fmt(activationDates[i]) : '',
      creationDate: creationDates[i] ? creationDates[i].toISOString() : '',
      completionDate: completionDates[i] ? fmt(completionDates[i]) : undefined,
      isProject: projectIdSet.has(ids[i]),
      areaTags: tagsOfArea || null,
      project,
      area,
    });
  }
  return todos;
`,
    operation,
    timeout,
  );

export const getListTodosViaJXA = (
  appId: string,
  commandListName: CommandListName,
  background = false,
): Promise<Todo[]> =>
  mapCollectionViaJxa(
    appId,
    `things.lists.byId('${commandListNameToListIdMapping[commandListName]}').toDos`,
    `Get ${commandListName} list`,
    { background, timeout: background ? 25_000 : undefined },
  );

export const getOpenTodosViaJXA = (appId: string): Promise<Todo[]> =>
  mapCollectionViaJxa(appId, 'things.toDos', 'Query todos', { onlyOpen: true });

export const getTodosByIdViaJXA = (appId: string, ids: string[]): Promise<Todo[]> => {
  const idList = ids.map((id) => `'${escapeJxa(id)}'`).join(', ');
  return mapTodosViaJxa(
    appId,
    `const todos = [${idList}]
      .map(id => things.toDos.whose({id: id})()[0] || things.projects.whose({id: id})()[0])
      .filter(t => t);`,
    'Get details',
  );
};

export const getOpenTodoCountsViaJXA = async (appId: string, projectIds: string[]): Promise<Record<string, number>> => {
  if (!projectIds.length) return {};
  const idList = projectIds.map((id) => `'${escapeJxa(id)}'`).join(', ');
  const counts = await executeJxa(
    `const things = Application('${appId}');
    const counts = {};
    [${idList}].forEach(id => {
      const project = things.projects.whose({id: id})()[0];
      counts[id] = project ? project.toDos.status().filter(s => s === 'open').length : 0;
    });
    return counts;`,
    'Count open to-dos',
  );
  return (counts ?? {}) as Record<string, number>;
};

const jxaFetches = [
  { name: 'tags', needs: ['tags'], expr: `things.tags().map(${mapTagJxa})` },
  { name: 'tagsWithHierarchy', needs: ['tagsWithHierarchy'], expr: `things.tags().map(${mapTagWithHierarchyJxa})` },
  { name: 'projects', needs: ['projects', 'lists'], expr: `things.projects().map(${mapProjectJxa})` },
  { name: 'areas', needs: ['areas', 'lists'], expr: `things.areas().map(${mapAreaJxa})` },
];

export async function getCollectionsJxa<K extends keyof CollectionMap>(
  appId: string,
  ...keys: K[]
): Promise<Pick<CollectionMap, K>> {
  const keySet = new Set<string>(keys);

  const script = [
    `const things = Application('${appId}');`,
    `const result = {};`,
    ...jxaFetches
      .filter(({ needs }) => needs.some((k) => keySet.has(k)))
      .map(({ name, expr }) => `result.${name} = ${expr};`),
    `return result;`,
  ].join('\n');

  const raw = await executeJxa(script, `Get ${keys.join(', ')}`);

  return Object.fromEntries(
    keys.map((key) => [key, key === 'lists' ? organizeLists(raw.projects, raw.areas) : raw[key]]),
  ) as Pick<CollectionMap, K>;
}

export const getQuickFindDataJXA = async (appId: string): Promise<QuickFindData> => {
  return executeJxa(
    `
    const things = Application('${appId}');
    const areaIds = things.areas.id();
    const areaNames = things.areas.name();
    const areas = areaIds.map((id, i) => ({ id, name: areaNames[i] }));

    const projectIds = things.projects.id();
    const projectNames = things.projects.name();
    const projectAreaNames = things.projects.area.name();
    const projects = projectIds.map((id, i) => ({
      id,
      name: projectNames[i],
      areaName: projectAreaNames[i] || undefined,
    }));

    const todoCollection = things.toDos;
    const todoIds = todoCollection.id();
    const todoNames = todoCollection.name();
    const todoStatuses = todoCollection.status();
    const todoProjectNames = todoCollection.project.name();
    const todoAreaNames = todoCollection.area.name();
    const todoProjectAreaNames = todoCollection.project.area.name();
    const todos = [];
    for (let i = 0; i < todoIds.length; i++) {
      if (todoStatuses[i] !== 'open') continue;
      todos.push({
        id: todoIds[i],
        name: todoNames[i],
        status: 'open',
        projectName: todoProjectNames[i] || undefined,
        areaName: todoAreaNames[i] || todoProjectAreaNames[i] || undefined,
      });
    }
    return { areas, projects, todos };
  `,
    'Get quick find data',
  );
};
