import { Action, ActionPanel, Form, Icon, type LaunchProps } from "@raycast/api"
import { FormValidation, useCachedPromise, useForm } from "@raycast/utils"
import type { Org, Priority } from "./api/types"
import {
	createWithToast,
	OrgDropdown,
	OrgFormError,
	OrgFormFooter,
	useOrgForm,
} from "./components/org-picker"
import { projects } from "./data/records"
import { createTask } from "./data/tasks"
import { currentAccount } from "./lib/account"
import { type DueChoice, dueDateFor } from "./lib/dates"
import { actIn } from "./lib/session"

type Values = {
	title: string
	projectId: string
	dueDate: Date | null
	priority: string
	description: string
}

const NO_PROJECT = ""

/**
 * Creates a task, assigned to the person, in the organization they pick (the
 * last one used to start with). The title and due date can come straight
 * from the command's arguments.
 */
export default function CreateTask(
	props: LaunchProps<{ arguments: { title?: string; due?: DueChoice | "" } }>
) {
	const form = useOrgForm("tasks")
	const { org } = form

	// Keyed by the sign-in too: who can see which projects differs by person,
	// even in an organization two accounts share (see `lib/account`).
	const projectList = useCachedPromise(
		// The account is only the cache key, so the callback never reads it.
		// eslint-disable-next-line @typescript-eslint/no-unused-vars
		async (selected: Org, _account: string) => projects(await actIn(selected)),
		[org as Org, currentAccount()],
		{ execute: org !== undefined, keepPreviousData: false }
	)

	const due = props.arguments.due
	const { handleSubmit, itemProps, setValue } = useForm<Values>({
		initialValues: {
			title: props.arguments.title ?? "",
			projectId: NO_PROJECT,
			dueDate: due ? dueDateFor(due, new Date()) : null,
			priority: "none",
			description: "",
		},
		validation: { title: FormValidation.Required },
		async onSubmit(values) {
			if (!org) return
			await createWithToast(
				org,
				{
					progress: "Creating task",
					done: "Task created",
					failed: "Couldn't create the task",
				},
				"tasks",
				(client) =>
					createTask(client, {
						title: values.title,
						description: values.description,
						priority: values.priority as Priority,
						dueDate: values.dueDate,
						projectId: values.projectId || undefined,
					})
			)
		},
	})

	if (form.choices.error && !form.choices.data) {
		return <OrgFormError form={form} />
	}

	return (
		<Form
			isLoading={form.choices.isLoading || projectList.isLoading}
			actions={
				org ? (
					<ActionPanel>
						<Action.SubmitForm
							title="Create Task"
							icon={Icon.Plus}
							onSubmit={handleSubmit}
						/>
					</ActionPanel>
				) : undefined
			}
		>
			<Form.TextField
				title="Title"
				placeholder="What needs doing?"
				{...itemProps.title}
			/>
			<OrgDropdown
				orgs={form.orgs}
				value={form.orgId}
				onChange={(id) => {
					form.setOrgId(id)
					// Projects belong to one organization.
					setValue("projectId", NO_PROJECT)
				}}
			/>
			<Form.Dropdown title="Project" {...itemProps.projectId}>
				<Form.Dropdown.Item
					value={NO_PROJECT}
					title="No project"
					icon={Icon.Person}
				/>
				{(projectList.data ?? []).map((project) => (
					<Form.Dropdown.Item
						key={project.id}
						value={project.id}
						title={project.name}
						icon={Icon.Folder}
					/>
				))}
			</Form.Dropdown>
			<Form.DatePicker
				title="Due"
				type={Form.DatePicker.Type.Date}
				{...itemProps.dueDate}
			/>
			<Form.Dropdown title="Priority" {...itemProps.priority}>
				<Form.Dropdown.Item value="none" title="No priority" />
				<Form.Dropdown.Item value="urgent" title="Urgent" />
				<Form.Dropdown.Item value="high" title="High" />
				<Form.Dropdown.Item value="medium" title="Medium" />
				<Form.Dropdown.Item value="low" title="Low" />
			</Form.Dropdown>
			<Form.TextArea title="Description" {...itemProps.description} />
			<OrgFormFooter
				form={form}
				none={{
					title: "Can't create tasks",
					text: "None of your organizations let you create tasks from Raycast.",
				}}
			/>
		</Form>
	)
}
