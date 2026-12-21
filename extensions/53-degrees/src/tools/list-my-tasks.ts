import { myOpenTasks, plannedToday } from "../data/tasks"
import { aiFanOut, leftOut } from "../lib/ai"

/**
 * The person's open tasks, due soonest first, and what's planned on their
 * Planner today, in every organization where Raycast AI is available.
 */
export default async function listMyTasks() {
	const now = new Date()
	const result = await aiFanOut(["tasks"], async (client) => {
		const [open, planned] = await Promise.all([
			myOpenTasks(client),
			plannedToday(client, now),
		])
		return {
			organization: client.org.name,
			openTasks: open.map((task) => ({
				title: task.title,
				stage: task.stage,
				priority: task.priority,
				dueDate: task.dueDate,
				url: client.link("tasks", task.id),
			})),
			plannedToday: planned.map((task) => ({
				title: task.title,
				done: task.done,
				plannedStart: task.plannedStart,
				url: client.link("tasks", task.id),
			})),
		}
	})
	return {
		organizations: result.results.map(({ data }) => data),
		notIncluded: leftOut(result),
	}
}
