import { getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { baseURI, refreshToken } from "./WebClient";
import { fetchWithTimeout } from "./HttpClient";
import { TaskSource, taskViewQuery } from "./TaskViews";
import {
  mockPrivateTaskStatuses,
  mockProjectMembers,
  mockProjects,
  mockTaskLists,
  mockTasks,
  mockTaskStatuses,
  mockTypeOfWork,
} from "./MockData";

interface company {
  id: string;
  name: string;
}

interface projectStatus {
  type: string;
}

export interface project {
  id: string;
  name: string;
  isBillableByDefault: boolean;
  projectKey?: string;
  company?: company;
  projectStatus: projectStatus;
}

interface taskStatus {
  type: string;
  icon: string;
}

export interface TaskStatus {
  id: string;
  name: string;
  type: string;
  order?: number;
}

export interface TaskList {
  id: string;
  name: string;
  order?: number;
  isArchived: boolean;
}

export interface ProjectMember {
  id: string;
  userId: string;
  firstName?: string | null;
  lastName?: string | null;
  isDeactivated: boolean;
  isExternal: boolean;
}

export interface task {
  id: string;
  name: string;
  projectId?: string;
  project?: project;
  typeOfWorkId?: string;
  taskIdentifier?: string;
  taskStatus: taskStatus;
  parentId?: string;
}

export interface typeOfWork {
  id: string;
  name: string;
}

const useMockData = false;

const preferences = getPreferenceValues<Preferences>();
const MAX_REQUEST_RETRIES = 1;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RequestError = Error & { status?: number };

export interface ReferenceDataOptions {
  throwOnError?: boolean;
}

export interface TaskRequestOptions {
  includeDone?: boolean;
  throwOnError?: boolean;
}

interface ReferenceDataRequestOptions extends ReferenceDataOptions {
  permissionDeniedMessage?: string;
}

const getRequestOptions = (token: string) => ({
  method: "GET",
  headers: {
    Authorization: `Bearer ${token}`,
  },
  redirect: "follow" as const,
});

const isRetryableRequestError = (error: RequestError) =>
  error.name === "TimeoutError" ||
  error.name === "AbortError" ||
  (error.name === "FetchError" && (!error.status || error.status === 429 || error.status >= 500));

const delayBeforeRetry = (error: RequestError) =>
  error.status === 429 ? new Promise((resolve) => setTimeout(resolve, 1000)) : Promise.resolve();

const requestJson = async <T>(
  token: string,
  url: string,
  errorTitle: string,
  options: ReferenceDataRequestOptions,
  fallback: T,
): Promise<T> => {
  const loadData = async (currentToken: string, retryCount = 0, hasRefreshed = false): Promise<T> => {
    try {
      const response = await fetchWithTimeout(url, getRequestOptions(currentToken));
      if (response.status === 401 && !hasRefreshed) {
        const newTokens = await refreshToken();
        if (newTokens) {
          return loadData(newTokens.accessToken, retryCount, true);
        }
      }
      if (!response.ok) {
        const error: RequestError = new Error(`HTTP error! status: ${response.status}`);
        error.name = "FetchError";
        error.status = response.status;
        throw error;
      }

      return (await response.json()) as T;
    } catch (error) {
      const requestError = error as RequestError;
      if (retryCount < MAX_REQUEST_RETRIES && isRetryableRequestError(requestError)) {
        await delayBeforeRetry(requestError);
        return loadData(currentToken, retryCount + 1, hasRefreshed);
      }

      if (options.throwOnError) {
        const surfacedError: RequestError = new Error(
          requestError.status === 403 && options.permissionDeniedMessage
            ? options.permissionDeniedMessage
            : `${errorTitle}: ${requestError.message}`,
        );
        surfacedError.name = requestError.name;
        surfacedError.status = requestError.status;
        throw surfacedError;
      }

      showFailureToast(requestError, {
        title:
          requestError.name === "FetchError" || requestError.name === "TimeoutError" ? errorTitle : requestError.name,
        message: `${requestError.name}: ${requestError.message}`,
      });
      console.error(requestError);
      return fallback;
    }
  };

  return loadData(token);
};

const getReferenceData = <T>(
  token: string,
  url: string,
  errorTitle: string,
  options: ReferenceDataRequestOptions = {},
): Promise<T[]> => requestJson<T[]>(token, url, errorTitle, options, []);

const normalizeProject = (project: project): project => ({
  id: project.id,
  name: project.name,
  isBillableByDefault: project.isBillableByDefault,
  projectKey: project.projectKey,
  company: project.company ? { id: project.company.id, name: project.company.name } : undefined,
  projectStatus: {
    type: project.projectStatus?.type ?? "",
  },
});

const normalizeTask = (task: task): task => ({
  id: task.id,
  name: task.name,
  projectId: task.projectId ?? undefined,
  project: task.project ? normalizeProject(task.project) : undefined,
  typeOfWorkId: task.typeOfWorkId,
  taskIdentifier: task.taskIdentifier || undefined,
  taskStatus: {
    type: task.taskStatus?.type ?? "",
    icon: task.taskStatus?.icon ?? "",
  },
  parentId: task.parentId,
});

export const getProjects =
  (token: string, searchText: string, pageSize: number) =>
  async (options: {
    page: number;
  }): Promise<{
    data: project[];
    hasMore: boolean;
  }> => {
    if (useMockData) {
      return { data: mockProjects, hasMore: false };
    }
    let filterBy = preferences.showDoneProjects ? "" : "projectStatus/type ne 'closed'";
    if (searchText !== "") {
      const searchTextIsUuid = searchText.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

      if (filterBy) {
        filterBy = filterBy + " and ";
      }

      if (searchTextIsUuid) {
        filterBy = filterBy + `id eq guid'${encodeURIComponent(searchText)}'`;
      } else {
        const encodedSearchText = encodeURIComponent(searchText.replaceAll("'", "''"));
        filterBy = filterBy + `(substringof('${encodedSearchText}',name) or projectKey eq '${encodedSearchText}')`;
      }
    }

    const loadProjects = async (
      activeToken: string,
      retryCount = 0,
      hasRefreshedToken = false,
    ): Promise<{ data: project[]; hasMore: boolean }> =>
      fetchWithTimeout(
        new URL(
          `${baseURI}/projects?page=${options.page + 1}&pageSize=${pageSize}&orderby=updatedOn desc${filterBy ? "&filterby=" + filterBy : ""}`,
        ),
        getRequestOptions(activeToken),
      )
        .then(async (response) => {
          if (!response.ok) {
            if (response.status === 401 && !hasRefreshedToken) {
              const bodyText = await response.text();
              if (bodyText.match(/token expired/i)) {
                const newTokens = await refreshToken();
                if (newTokens) {
                  return loadProjects(newTokens.accessToken, retryCount, true);
                }
              }
            }
            const error: RequestError = new Error(`HTTP error! status: ${response.status}`);
            error.name = "FetchError";
            error.status = response.status;
            throw error;
          }

          const data = await response.text();
          if (!hasRefreshedToken && data.match(/token expired/i)) {
            const newTokens = await refreshToken();
            if (newTokens) {
              return loadProjects(newTokens.accessToken, retryCount, true);
            }
            return { data: [], hasMore: false };
          }

          return {
            data: (JSON.parse(data) as project[]).map(normalizeProject),
            hasMore: Number(response.headers.get("aw-totalitems")) > pageSize * (options.page + 1),
          };
        })
        .catch(async (e: RequestError) => {
          if (retryCount < MAX_REQUEST_RETRIES && isRetryableRequestError(e)) {
            await delayBeforeRetry(e);
            return loadProjects(activeToken, retryCount + 1, hasRefreshedToken);
          }

          showFailureToast(e, {
            title: e.name === "FetchError" || e.name === "TimeoutError" ? "Couldn't load Projects" : e.name,
            message: `${e.name}: ${e.message}`,
          });
          console.error(e);
          return { data: [] as project[], hasMore: false };
        });

    return loadProjects(token);
  };

/** Loads one project by ID, including closed projects. Throws when the project cannot be loaded. */
export const getProject = async (token: string, projectId: string): Promise<project> => {
  if (!uuidPattern.test(projectId)) throw new Error("Couldn't load project: the project ID is not a valid UUID.");

  return normalizeProject(
    await requestJson<project>(
      token,
      `${baseURI}/projects/${projectId}`,
      "Couldn't load project",
      { throwOnError: true },
      undefined as never,
    ),
  );
};

// A named view always shows open tasks. Project and time-entry pickers retain their own done-task settings.
type TaskScope = string | { view: TaskSource };

function taskQuery(scope: TaskScope | undefined, includeDone: boolean) {
  if (scope && typeof scope === "object") return taskViewQuery(scope.view, new Date());
  const path =
    scope === "private"
      ? "me/privatetasks"
      : scope
        ? `projects/${encodeURIComponent(scope)}/projecttasks`
        : "me/allavailabletasks";
  const query: Record<string, string> = {};
  if (!includeDone) query.filterby = "taskstatus/type ne 'done'";
  return { path, query };
}

export const getTasks =
  (token: string, searchText: string, pageSize: number, scope?: TaskScope, requestOptions: TaskRequestOptions = {}) =>
  async (paginationOptions: { page: number }): Promise<{ data: task[]; hasMore: boolean }> => {
    if (useMockData) {
      return { data: mockTasks, hasMore: false };
    }
    const { path, query } = taskQuery(scope, preferences.showDoneTasks || !!requestOptions.includeDone);
    if (searchText) {
      const term = searchText.replaceAll("'", "''");
      const nameFilter = `substringof('${term}',name)`;
      const search = uuidPattern.test(term)
        ? `id eq guid'${term}'`
        : path === "me/privatetasks"
          ? nameFilter
          : `(${nameFilter} or substringof('${term}',project/name) or substringof('${term}', taskIdentifier))`;
      query.filterby = [query.filterby, search].filter(Boolean).join(" and ");
    }
    const url = new URL(`${baseURI}/${path}`);
    url.search = new URLSearchParams({
      ...query,
      page: String(paginationOptions.page + 1),
      pageSize: String(pageSize),
    }).toString();

    const loadTasks = async (
      activeToken: string,
      retryCount = 0,
      hasRefreshedToken = false,
    ): Promise<{ data: task[]; hasMore: boolean }> =>
      fetchWithTimeout(url, getRequestOptions(activeToken))
        .then(async (response) => {
          if (!response.ok) {
            if (response.status === 401 && !hasRefreshedToken) {
              const bodyText = await response.text();
              if (bodyText.match(/token expired/i)) {
                const newTokens = await refreshToken();
                if (newTokens) {
                  return loadTasks(newTokens.accessToken, retryCount, true);
                }
              }
            }
            const error: RequestError = new Error(`HTTP error! status: ${response.status}`);
            error.name = "FetchError";
            error.status = response.status;
            throw error;
          }

          const data = await response.text();
          if (!hasRefreshedToken && data.match(/token expired/i)) {
            const newTokens = await refreshToken();
            if (newTokens) {
              return loadTasks(newTokens.accessToken, retryCount, true);
            }
            return { data: [], hasMore: false };
          }

          return {
            data: (JSON.parse(data) as task[]).map(normalizeTask),
            hasMore: Number(response.headers.get("aw-totalitems")) > pageSize * (paginationOptions.page + 1),
          };
        })
        .catch(async (e: RequestError) => {
          if (retryCount < MAX_REQUEST_RETRIES && isRetryableRequestError(e)) {
            await delayBeforeRetry(e);
            return loadTasks(activeToken, retryCount + 1, hasRefreshedToken);
          }

          if (requestOptions.throwOnError) throw e;

          showFailureToast(e, {
            title: e.name === "FetchError" || e.name === "TimeoutError" ? "Couldn't load Tasks" : e.name,
            message: `${e.name}: ${e.message}`,
          });
          console.error(e);
          return { data: [], hasMore: false };
        });

    return loadTasks(token);
  };

export const getTimeEntryTasks = async (token: string, projectId?: string, initialTaskId?: string): Promise<task[]> => {
  // Without a project, private tasks are loaded separately so they stay selectable
  // even when the combined list exceeds one page.
  const [{ data: firstPage }, { data: privateTasks }] = await Promise.all([
    getTasks(token, "", 1000, projectId)({ page: 0 }),
    projectId ? { data: [] as task[] } : getTasks(token, "", 1000, "private")({ page: 0 }),
  ]);
  const loadedIds = new Set(firstPage.map((task) => task.id));
  const tasks = [...firstPage, ...privateTasks.filter((task) => !loadedIds.has(task.id))];
  if (!initialTaskId || initialTaskId === "none" || tasks.some((task) => task.id === initialTaskId)) return tasks;

  const { data } = await getTasks(token, initialTaskId, 1, projectId, { includeDone: true })({ page: 0 });
  const selected = data.find((task) => task.id === initialTaskId);
  return selected ? [selected, ...tasks] : tasks;
};

export const getTypesOfWork = async (token: string): Promise<string | typeOfWork[]> => {
  if (useMockData) {
    return mockTypeOfWork;
  }
  const loadTypesOfWork = async (
    activeToken: string,
    retryCount = 0,
    hasRefreshedToken = false,
  ): Promise<string | typeOfWork[]> =>
    fetchWithTimeout(`${baseURI}/typeofwork?OrderBy=name`, getRequestOptions(activeToken))
      .then(async (response) => {
        if (!response.ok) {
          if (response.status === 401 && !hasRefreshedToken) {
            const bodyText = await response.text();
            if (bodyText.match(/token expired/i)) {
              const newTokens = await refreshToken();
              if (newTokens) {
                return loadTypesOfWork(newTokens.accessToken, retryCount, true);
              }
              return "Invalid Token";
            }
          }
          const error: RequestError = new Error(`HTTP error! status: ${response.status}`);
          error.name = "FetchError";
          error.status = response.status;
          throw error;
        }

        const result = await response.text();
        if (!hasRefreshedToken && result.match(/token expired/i)) {
          const newTokens = await refreshToken();
          if (newTokens) {
            return loadTypesOfWork(newTokens.accessToken, retryCount, true);
          }
          return "Invalid Token";
        }
        return <Array<typeOfWork>>JSON.parse(result);
      })
      .catch(async (e: RequestError) => {
        if (retryCount < MAX_REQUEST_RETRIES && isRetryableRequestError(e)) {
          await delayBeforeRetry(e);
          return loadTypesOfWork(activeToken, retryCount + 1, hasRefreshedToken);
        }

        showFailureToast(e, {
          title: e.name === "FetchError" || e.name === "TimeoutError" ? "Couldn't load Types of work" : e.name,
          message: `${e.name}: ${e.message}`,
        });
        console.error(e);
        return "error";
      });

  return loadTypesOfWork(token);
};

export const getTaskStatuses = async (
  token: string,
  projectId: string,
  options: ReferenceDataOptions = {},
): Promise<TaskStatus[]> => {
  if (useMockData) {
    return mockTaskStatuses;
  }

  if (!projectId || projectId === "none") return [];

  const statuses = await getReferenceData<TaskStatus>(
    token,
    `${baseURI}/projects/${projectId}/taskstatuses`,
    "Couldn´t load task statuses",
    options,
  );
  return statuses.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
};

export const getPrivateTaskStatuses = async (
  token: string,
  options: ReferenceDataOptions = {},
): Promise<TaskStatus[]> => {
  if (useMockData) {
    return mockPrivateTaskStatuses;
  }

  const statuses = await getReferenceData<TaskStatus>(
    token,
    `${baseURI}/me/privatetasks/taskstatuses?pageSize=1000&orderby=order asc`,
    "Couldn´t load private task statuses",
    options,
  );
  return statuses.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
};

export const getTaskLists = async (
  token: string,
  projectId: string,
  options: ReferenceDataOptions = {},
): Promise<TaskList[]> => {
  if (useMockData) {
    return mockTaskLists;
  }

  if (!projectId || projectId === "none") return [];

  const taskLists = await getReferenceData<TaskList>(
    token,
    `${baseURI}/projects/${projectId}/tasklists?pageSize=1000&orderby=order asc`,
    "Couldn´t load task lists",
    {
      ...options,
      permissionDeniedMessage:
        "You don't have permission to read task lists for this project. awork requires project-planning-data:read.",
    },
  );
  return taskLists.filter((taskList) => !taskList.isArchived);
};

export const getProjectMembers = async (
  token: string,
  projectId: string,
  options: ReferenceDataOptions = {},
): Promise<ProjectMember[]> => {
  if (useMockData) {
    return mockProjectMembers;
  }

  if (!projectId || projectId === "none") return [];

  const members = await getReferenceData<ProjectMember>(
    token,
    `${baseURI}/projects/${projectId}/members?pageSize=1000`,
    "Couldn´t load project members",
    {
      ...options,
      permissionDeniedMessage:
        "You don't have permission to read members for this project. awork requires project-master-data:read or project ownership.",
    },
  );
  return members
    .filter((member) => !member.isDeactivated)
    .sort((a, b) =>
      `${a.firstName ?? ""} ${a.lastName ?? ""}`.localeCompare(`${b.firstName ?? ""} ${b.lastName ?? ""}`),
    );
};
