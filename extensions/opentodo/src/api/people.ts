import type { OpenTodoClient } from "./client";
import { isCalendarDay } from "./compatibility";
import { OpenTodoApiError, ServerUpdateRequiredError } from "./errors";
import { getLocalTimeZone } from "../lib/dates";
import { isEncryptedValue, requireWritableText } from "../lib/e2ee";

// Only the People command and the explicit link picker read the directory.
// Keep it out of the cached core snapshot, widgets, search and AI tools.
export interface Person {
  id: string;
  name: string;
  nickname?: string;
  timezone?: string;
  pinned?: boolean;
  created_at: number;
  heard_on?: string | null;
  quiet_until?: string | null;
  every?: number | null;
  circle_ids?: string[];
  dates?: { kind: string; date: string }[] | string;
  archived?: boolean;
  deleted_at?: number | null;
  died_on?: string;
}

export interface Circle {
  id: string;
  name: string;
  every?: number;
  rule?: string;
  deleted_at?: number | null;
}

export interface Interaction {
  on: string;
  how: "" | "call" | "met" | "message";
  what: string;
}

export const groupTitles = {
  talk: "Talk About",
  waiting: "Waiting For",
  about: "About",
  lent: "Lent",
  borrowed: "Borrowed",
};
export type LinkGroup = keyof typeof groupTitles;
export type LinkChoice = Extract<LinkGroup, "talk" | "about" | "waiting">;
export type PersonTasks = Record<LinkGroup, string[]>;
type TaskLinks = { open_tasks: Record<string, { id: string }[]> };

function requirePerson(row: Person, expectedId?: string): Person {
  if (
    !row?.id ||
    typeof row.id !== "string" ||
    (expectedId && row.id !== expectedId) ||
    !row.name ||
    typeof row.name !== "string" ||
    !Number.isFinite(row.created_at) ||
    !Number.isFinite(new Date(row.created_at).getTime()) ||
    [row.nickname, row.timezone, row.died_on].some(
      (s) => s != null && typeof s !== "string",
    ) ||
    [row.quiet_until, row.heard_on].some(
      (s) => s != null && s !== "" && !isCalendarDay(s),
    ) ||
    [row.archived, row.pinned].some(
      (v) => v != null && typeof v !== "boolean",
    ) ||
    (row.every != null &&
      (!Number.isInteger(row.every) || row.every < 0 || row.every > 3650)) ||
    (row.circle_ids != null &&
      (!Array.isArray(row.circle_ids) ||
        row.circle_ids.some((id) => typeof id !== "string"))) ||
    (row.dates != null &&
      !isEncryptedValue(
        typeof row.dates === "string" ? row.dates : undefined,
      ) &&
      (!Array.isArray(row.dates) ||
        row.dates.some(
          (d) => typeof d?.date !== "string" || typeof d.kind !== "string",
        )))
  )
    throw new ServerUpdateRequiredError();
  // Discard addresses, photos, and the rest of the profile at the boundary.
  return {
    id: row.id,
    name: row.name,
    nickname: row.nickname,
    timezone: row.timezone,
    created_at: row.created_at,
    pinned: row.pinned,
    heard_on: row.heard_on,
    every: row.every,
    quiet_until: row.quiet_until,
    dates: Array.isArray(row.dates)
      ? row.dates
          .filter((d) => d.kind === "birthday")
          .map(({ kind, date }) => ({ kind, date }))
      : undefined,
    circle_ids: row.circle_ids,
    deleted_at: row.deleted_at,
    archived: row.archived,
    died_on: row.died_on,
  };
}

function requireInteraction(row: Interaction) {
  if (
    !isCalendarDay(row?.on) ||
    typeof row.what !== "string" ||
    !["", "call", "met", "message"].includes(row.how)
  )
    throw new ServerUpdateRequiredError();
  return row;
}

function personPath(id: string) {
  return `/api/v1/people/${encodeURIComponent(id)}`;
}

async function requirePeople(client: OpenTodoClient) {
  if (client.isWorkspaceScopedToken)
    throw new Error(
      "People requires an account-wide Full token. Workspace tokens cannot access contacts.",
    );
  await client.requireFeature("people");
}

export async function listDirectory(client: OpenTodoClient) {
  await requirePeople(client);
  try {
    const [directory, groups] = await Promise.all([
      client.request<{ people: Person[] }>("/api/v1/people"),
      client.request<{ circles: Circle[] }>("/api/v1/circles"),
    ]);
    if (
      !Array.isArray(directory?.people) ||
      !Array.isArray(groups?.circles) ||
      groups.circles.some(
        (c) =>
          typeof c?.id !== "string" ||
          typeof c.name !== "string" ||
          (c.every != null &&
            (!Number.isInteger(c.every) || c.every < 0 || c.every > 3650)),
      )
    )
      throw new ServerUpdateRequiredError();
    return {
      people: directory.people.map((p) => requirePerson(p)),
      circles: groups.circles,
    };
  } catch (error) {
    if (
      error instanceof OpenTodoApiError &&
      (error.isInsufficientScope() || error.isTokenRestricted())
    )
      throw new Error(
        "OpenTodo requires an account-wide Full token to read People.",
      );
    throw error;
  }
}

// The account-wide endpoint returns summaries without workspace state. Take
// only the IDs, preserving server order. Titles come from the scoped task list.
function readLinks(result: TaskLinks): PersonTasks {
  function ids(group: LinkGroup) {
    const rows = result?.open_tasks?.[group];
    if (rows === undefined && (group === "lent" || group === "borrowed"))
      return [];
    if (
      !Array.isArray(rows) ||
      rows.some((t) => !t?.id || typeof t.id !== "string")
    )
      throw new ServerUpdateRequiredError();
    return rows.map((t) => t.id);
  }
  return {
    talk: ids("talk"),
    waiting: ids("waiting"),
    about: ids("about"),
    lent: ids("lent"),
    borrowed: ids("borrowed"),
  };
}

async function personLinks(client: OpenTodoClient, id: string) {
  const result = await client.request<TaskLinks>(personPath(id) + "/tasks", {
    query: { timezone: getLocalTimeZone() },
  });
  return readLinks(result);
}

// The server can recognize an existing wait by nickname, even if the task
// has no explicit link. Only the server knows which person's wait it is.
export async function currentLink(
  client: OpenTodoClient,
  personId: string,
  taskId: string,
  workspaceId: string,
) {
  await requirePeople(client);
  const [links] = await Promise.all([
    personLinks(client, personId),
    client.openTaskInWorkspace(taskId, workspaceId),
  ]);
  return (Object.keys(links) as LinkGroup[]).find((key) =>
    links[key].includes(taskId),
  );
}

export async function getBrief(
  client: OpenTodoClient,
  id: string,
  workspaceId: string,
) {
  await requirePeople(client);
  if (!workspaceId) throw new Error("Select a workspace first.");
  const path = personPath(id);
  const [person, linked, recent, tasks] = await Promise.all([
    client.request<Person>(path),
    personLinks(client, id),
    client.request<{ history: Interaction[] }>(path + "/history"),
    client.listTasks({ workspace_id: workspaceId }),
  ]);
  if (!Array.isArray(recent?.history)) throw new ServerUpdateRequiredError();
  const included = new Set(Object.values(linked).flat());
  return {
    person: requirePerson(person, id),
    linked,
    history: recent.history.map(requireInteraction).slice(0, 5),
    tasks: tasks.filter(
      (t) => included.has(t.id) && !t.completed_at && !t.deleted_at,
    ),
  };
}

export function interactionSummaryError(value = "") {
  const text = value.trim();
  if ([...text].length > 280 || /[\r\n]/.test(text))
    return "Use one line of up to 280 characters.";
}

export async function logInteraction(
  client: OpenTodoClient,
  id: string,
  input: Interaction,
) {
  await requirePeople(client);
  const { on, how } = input;
  const what = input.what.trim();
  const error = interactionSummaryError(what);
  if (error) throw new Error(error);
  if (how || what) requireWritableText(await client.getMe());
  const row = await client.request<Interaction>(personPath(id) + "/history", {
    method: "POST",
    body: { on, ...(how && { how }), ...(what && { what }) },
    idempotent: true,
  });
  return requireInteraction(row);
}

export async function snoozePerson(
  client: OpenTodoClient,
  id: string,
  until: string | null,
) {
  await requirePeople(client);
  const person = requirePerson(
    await client.request<Person>(personPath(id), {
      method: "PATCH",
      body: { quiet_until: until },
    }),
    id,
  );
  if ((person.quiet_until ?? null) !== until)
    throw new ServerUpdateRequiredError();
  return person;
}

export async function linkPersonTask(
  client: OpenTodoClient,
  id: string,
  taskId: string,
  group: LinkChoice | null,
) {
  await requirePeople(client);
  if (group === "waiting") requireWritableText(await client.getMe());
  const result = await client.request<TaskLinks>(
    personPath(id) + "/tasks/" + encodeURIComponent(taskId),
    group ? { method: "PUT", body: { group } } : { method: "DELETE" },
  );
  const links = readLinks(result);
  if (
    group
      ? !links[group].includes(taskId)
      : Object.values(links).some((ids) => ids.includes(taskId))
  )
    throw new ServerUpdateRequiredError();
  return links;
}
