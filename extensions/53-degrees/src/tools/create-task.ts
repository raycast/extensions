import type { Tool } from "@raycast/api"
import type { Priority } from "../api/types"
import { createTask } from "../data/tasks"
import { aiConfirmedOrg, aiConfirmOrg } from "../lib/ai"
import { rememberOrg } from "../lib/session"

type Input = {
	/** What needs doing, in a few words. */
	title: string
	/** More detail, as plain text. */
	description?: string
	/** The due date as YYYY-MM-DD. */
	dueDate?: string
	/** One of urgent, high, medium, low or none. */
	priority?: Priority
	/**
	 * The organization's name, when the person has more than one and said
	 * which. Leave it out to use the one they used last.
	 */
	organization?: string
}

function dueDateOf(value: string | undefined): Date | null {
	if (!value) return null
	const date = new Date(`${value.slice(0, 10)}T00:00:00`)
	return Number.isNaN(date.getTime()) ? null : date
}

/** Creates a task assigned to the person, after they confirm it. */
export default async function createTaskTool(input: Input) {
	const client = await aiConfirmedOrg("tasks", input)
	const created = await createTask(client, {
		title: input.title,
		description: input.description,
		priority: input.priority,
		dueDate: dueDateOf(input.dueDate),
	})
	await rememberOrg(client.org)
	return {
		organization: client.org.name,
		url: client.link("tasks", created.id),
	}
}

/**
 * Asks before creating the task. The organization is resolved here and kept, so
 * the task goes to the one the confirmation names, or nowhere.
 */
export const confirmation: Tool.Confirmation<Input> = async (input) => ({
	message: "Create this task in 53°?",
	info: [
		{ name: "Title", value: input.title },
		{ name: "Organization", value: (await aiConfirmOrg("tasks", input)).name },
		{ name: "Due", value: input.dueDate },
		{ name: "Priority", value: input.priority },
		{ name: "Description", value: input.description },
	],
})
