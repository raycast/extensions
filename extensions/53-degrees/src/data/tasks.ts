/**
 * Tasks: today's Planner, the person's open tasks, completing one and
 * creating one.
 */
import type { Created, ListOf, PlannedTask, Priority, Task } from "../api/types"
import { dayRange, isoDay } from "../lib/dates"
import { doneStageId } from "../lib/records"
import type { OrgClient } from "../lib/session"
import { myMemberId, stages } from "./org-cache"
import { allPages } from "./pages"

/** The tasks planned into today on the person's Planner. */
export async function plannedToday(
	client: OrgClient,
	now: Date
): Promise<PlannedTask[]> {
	const { data } = await client.get<ListOf<PlannedTask>>(
		"/planner",
		dayRange(now)
	)
	return data
}

/** The open tasks assigned to the person, due soonest first. */
export async function myOpenTasks(client: OrgClient): Promise<Task[]> {
	const memberId = await myMemberId(client)
	if (!memberId) return []
	const [tasks, pipeline] = await Promise.all([
		allPages<Task>(client, "/tasks", { assignedTo: memberId }),
		stages(client, "tasks"),
	])
	const closed = new Set(
		pipeline.filter((stage) => stage.status === "closed").map((s) => s.id)
	)
	const due = (task: Task) =>
		task.dueDate ? new Date(task.dueDate).getTime() : Number.POSITIVE_INFINITY
	return tasks
		.filter((task) => !closed.has(task.stageId))
		.sort((a, b) => due(a) - due(b))
}

/** Moves a task to its pipeline's finished stage. */
export async function completeTask(
	client: OrgClient,
	taskId: string
): Promise<void> {
	const stageId = doneStageId(await stages(client, "tasks"))
	if (!stageId) {
		throw new Error(
			`Tasks in ${client.org.name} have no finished stage to move this to.`
		)
	}
	await client.patch(`/tasks/${encodeURIComponent(taskId)}`, { stageId })
}

type NewTask = {
	title: string
	description?: string
	priority?: Priority
	dueDate?: Date | null
	/** Add it to this project; without one, it's the person's own task. */
	projectId?: string
}

/**
 * Creates a task assigned to the person. With a project it goes on that
 * project; without one it's a task of their own (`POST /tasks`).
 */
export async function createTask(
	client: OrgClient,
	task: NewTask
): Promise<Created> {
	const assignedTo = (await myMemberId(client)) ?? undefined
	const body = {
		title: task.title.trim(),
		description: task.description?.trim() || undefined,
		priority: task.priority,
		dueDate: task.dueDate ? isoDay(task.dueDate) : undefined,
		assignedTo,
	}
	const path = task.projectId
		? `/projects/${encodeURIComponent(task.projectId)}/tasks`
		: "/tasks"
	return client.post<Created>(path, body)
}
