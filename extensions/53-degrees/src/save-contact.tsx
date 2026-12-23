import { Action, ActionPanel, BrowserExtension, environment, Form, getSelectedText, Icon } from "@raycast/api"
import { FormValidation, useForm } from "@raycast/utils"
import { useEffect, useState } from "react"
import { createWithToast, OrgDropdown, OrgFormError, OrgFormFooter, useOrgForm } from "./components/org-picker"
import { savePerson } from "./data/records"
import { type ContactDraft, contactFromPage } from "./lib/contact"

type Values = {
	firstName: string
	lastName: string
	email: string
	title: string
	phone: string
	link: string
	notes: string
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * What's in front of the person: the selected text, and the browser's active
 * tab when Raycast's browser extension is installed. Either can be missing.
 */
async function readPage(): Promise<ContactDraft> {
	const selectedText = await getSelectedText().catch(() => undefined)
	let tab: { url?: string; title?: string } | undefined
	if (environment.canAccess(BrowserExtension)) {
		const tabs = await BrowserExtension.getTabs().catch(() => [])
		tab = tabs.find((candidate) => candidate.active)
	}
	return contactFromPage({ url: tab?.url, title: tab?.title, selectedText })
}

/**
 * Saves a person as a contact, filled in from the current browser tab or the
 * selected text, for the person to check before saving.
 */
export default function SaveContact() {
	const form = useOrgForm("contacts")
	const { org } = form
	const [linkType, setLinkType] = useState<string>("website")

	const { handleSubmit, itemProps, setValue } = useForm<Values>({
		initialValues: {
			firstName: "",
			lastName: "",
			email: "",
			title: "",
			phone: "",
			link: "",
			notes: "",
		},
		validation: {
			firstName: FormValidation.Required,
			lastName: FormValidation.Required,
			email: (value) => {
				if (!value?.trim()) return "An email address is required"
				if (!EMAIL.test(value.trim())) return "Enter a valid email address"
			},
			link: (value) => {
				if (value?.trim() && !/^https?:\/\/\S+$/i.test(value.trim())) {
					return "Enter a full web address, starting with https://"
				}
			},
		},
		async onSubmit(values) {
			if (!org) return
			await createWithToast(
				org,
				{
					progress: "Saving contact",
					done: "Contact saved",
					failed: "Couldn't save the contact",
				},
				"contacts",
				(client) =>
					savePerson(client, {
						...values,
						link: values.link.trim() ? { type: linkType, url: values.link.trim() } : null,
					})
			)
		},
	})

	const [reading, setReading] = useState(true)
	useEffect(() => {
		void readPage()
			.then((draft) => {
				setValue("firstName", draft.firstName)
				setValue("lastName", draft.lastName)
				setValue("email", draft.email)
				setValue("title", draft.title)
				setValue("phone", draft.phone)
				if (draft.link) {
					setValue("link", draft.link.url)
					setLinkType(draft.link.type)
				}
			})
			.finally(() => setReading(false))
		// Read once, when the form opens.
	}, [setValue])

	if (form.choices.error && !form.choices.data) {
		return <OrgFormError form={form} />
	}

	return (
		<Form
			isLoading={form.choices.isLoading || reading}
			actions={
				org ? (
					<ActionPanel>
						<Action.SubmitForm title="Save Contact" icon={Icon.AddPerson} onSubmit={handleSubmit} />
					</ActionPanel>
				) : undefined
			}
		>
			<OrgDropdown orgs={form.orgs} value={form.orgId} onChange={form.setOrgId} />
			<Form.TextField title="First name" placeholder="Ada" {...itemProps.firstName} />
			<Form.TextField title="Last name" placeholder="Lovelace" {...itemProps.lastName} />
			<Form.TextField title="Email" placeholder="ada@example.com" {...itemProps.email} />
			<Form.TextField title="Job title" placeholder="Founder" {...itemProps.title} />
			<Form.TextField title="Phone" placeholder="+1 555 010 9999" {...itemProps.phone} />
			<Form.Dropdown id="linkType" title="Link type" value={linkType} onChange={setLinkType}>
				<Form.Dropdown.Item value="website" title="Website" />
				<Form.Dropdown.Item value="linkedin" title="LinkedIn" />
				<Form.Dropdown.Item value="x" title="X" />
				<Form.Dropdown.Item value="github" title="GitHub" />
			</Form.Dropdown>
			<Form.TextField title="Link" placeholder="https://" {...itemProps.link} />
			<Form.TextArea title="Notes" placeholder="Where you met, what they need…" {...itemProps.notes} />
			<OrgFormFooter
				form={form}
				none={{
					title: "Can't save contacts",
					text: "None of your organizations let you save contacts from Raycast.",
				}}
			/>
		</Form>
	)
}
