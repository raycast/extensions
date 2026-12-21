import { Action, ActionPanel, Form, Icon, type LaunchProps } from "@raycast/api"
import { FormValidation, useForm } from "@raycast/utils"
import {
	createWithToast,
	OrgDropdown,
	OrgFormError,
	OrgFormFooter,
	useOrgForm,
} from "./components/org-picker"
import { addIdea } from "./data/records"

type Values = {
	title: string
	description: string
}

/**
 * Brain dump: saves an idea, with an optional description, to Brain Space in
 * the organization the person picks (the last one used to start with). The
 * wording follows the app's Brain dump dialog. An idea typed as the command's
 * argument fills in the title, so a quick idea is one more keystroke away.
 */
export default function BrainDump(
	props: LaunchProps<{ arguments: { idea?: string } }>
) {
	const form = useOrgForm("ideas")
	const { org } = form

	const { handleSubmit, itemProps } = useForm<Values>({
		initialValues: {
			title: props.arguments.idea?.trim() ?? "",
			description: "",
		},
		validation: { title: FormValidation.Required },
		async onSubmit(values) {
			if (!org) return
			await createWithToast(
				org,
				{
					progress: "Saving idea",
					done: "Idea saved",
					failed: "Couldn't save the idea",
				},
				"brainSpace",
				(client) => addIdea(client, values.title, values.description)
			)
		},
	})

	if (form.choices.error && !form.choices.data) {
		return <OrgFormError form={form} />
	}

	return (
		<Form
			isLoading={form.choices.isLoading}
			actions={
				org ? (
					<ActionPanel>
						<Action.SubmitForm
							title="Save Idea"
							icon={Icon.LightBulb}
							onSubmit={handleSubmit}
						/>
					</ActionPanel>
				) : undefined
			}
		>
			<Form.TextField
				title="Idea"
				placeholder="What's the idea?"
				{...itemProps.title}
			/>
			<OrgDropdown
				orgs={form.orgs}
				value={form.orgId}
				onChange={form.setOrgId}
			/>
			<Form.TextArea
				title="Description"
				placeholder="Say a little more, if you like…"
				{...itemProps.description}
			/>
			<OrgFormFooter
				form={form}
				none={{
					title: "Can't save ideas",
					text: "None of your organizations let you save ideas from Raycast.",
				}}
			/>
		</Form>
	)
}
