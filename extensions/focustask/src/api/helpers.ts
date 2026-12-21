import {getPreferenceValues} from "@raycast/api"
import {
  ChecklistResponse,
  CreateTaskResponse,
  TasksResponse,
  TaskStatus,
} from "./types"
import {pickBy} from "lodash"

export const getApiRoot = () => {
  return "https://focustask.app"
}

const preferences = getPreferenceValues<Preferences>()

export const getTasks = async () => {
  const response = await fetchJson<TasksResponse>({path: "tasks"})
  return response
}

export const createTask = (data: {
  title: string
  note: string
  status: TaskStatus
  listId: string | undefined
}) => {
  // FocusTask's task model uses listId; older clients may have sent checklistId.
  // Send both so the selected list is honored whichever key the API reads.
  return fetchJson<CreateTaskResponse>({
    path: "tasks/create",
    method: "post",
    data: {
      title: data.title,
      note: data.note,
      status: data.status,
      listId: data.listId,
      checklistId: data.listId,
    },
  })
}

export const getChecklists = () => {
  return fetchJson<ChecklistResponse>({path: "lists"})
}

const fetchJson = async <T>({
  path,
  method = "get",
  data,
}: {
  path: string
  method?: "get" | "post"
  data?: Record<string, string | undefined>
}): Promise<T | {error: string}> => {
  const url = `${getApiRoot()}/api/${path}`
  data = data ? pickBy(data, (value) => value !== undefined) : undefined

  try {
    const result = await fetch(url, {
      headers: {
        Authorization: `Token ${preferences.key}`,
        "Content-Type": "application/json",
      },
      method,
      body: data ? JSON.stringify(data) : undefined,
    })

    const json = await result.json()

    return json as T
  } catch (e) {
    console.log("error:", e)

    return {error: e instanceof Error ? e.message : "Unknown Error"}
  }
}
