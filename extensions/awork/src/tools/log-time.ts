import { getProject, getTasks } from "../composables/FetchData";
import { getTokens } from "../composables/WebClient";
import { logTime } from "../logTime";

type Input = {
  /** The message for the time booking */
  note: string;
  /** The UUID of the awork project to log time on. Omit it for private tasks, which have no project. */
  projectId?: string;
  /** The UUID of the awork task to log time on. Required when no project is given. */
  taskId?: string;
  /** The UUID of the awork type of work */
  typeOfWorkId: string;
  /** The day for which to book time as an ISO 8601 date string */
  date?: string;
  /** The start time represented as an ISO 8601 time string or 'now' */
  startTime?: string;
  /**
   * The duration of the time booking in one of the following formats:
   * Xm (e.g. 15m)
   * Xh (e.g. 1h)
   * Xh Ym (e.g. 1h 30m)
   * XX,XX (e.g. 1,5)
   * XX:XX (e.g. 1:30)
   */
  duration: string;
};

export default async (input: Input) => {
  const tokens = await getTokens({ allowUserInteraction: false });
  if (!tokens) {
    throw new Error("awork authentication required. Open an awork command in Raycast and sign in first.");
  }
  // Lookups throw instead of falling back, so a failed request never books with a wrong billable flag.
  const tasks = input.taskId
    ? await getTasks(tokens.accessToken, input.taskId, 1, undefined, { includeDone: true, throwOnError: true })({
        page: 0,
      })
    : { data: [] };
  const task = tasks.data.find((t) => t.id === input.taskId);
  const projectId = input.projectId || task?.projectId;
  const project = task?.project ?? (projectId ? await getProject(tokens.accessToken, projectId) : undefined);
  return logTime(
    tokens.accessToken,
    {
      note: input.note,
      projectId: input.projectId || "none",
      taskId: input.taskId || "none",
      typeOfWorkId: input.typeOfWorkId,
      date: input.date ? new Date(input.date) : new Date(),
      startTime: input.startTime,
      duration: input.duration,
      isBillable: project?.isBillableByDefault ?? false,
    },
    tasks.data,
  );
};
