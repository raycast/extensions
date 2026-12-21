/**
 * What every "create something" form shares: which organization it creates
 * in (the last one used to start with), why the others aren't offered, and
 * the toast that follows a save, with a link to open what was made.
 */
import { Form, List, open, popToRoot, showToast, Toast } from "@raycast/api"
import { useEffect, useState } from "react"
import type { FeatureKey, Org } from "../api/types"
import { useOrgData } from "../hooks/use-org-data"
import { messageOf } from "../lib/errors"
import { partitionOrgs } from "../lib/orgs"
import {
	actIn,
	defaultOrg,
	linkTo,
	type OrgClient,
	rememberOrg,
} from "../lib/session"
import type { GoEntity } from "../lib/urls"
import { ErrorEmptyView } from "./shared"

/**
 * The organizations a form can create in for `feature`, and the one picked.
 * It starts on the organization used last.
 */
export function useOrgForm(feature: FeatureKey) {
	const choices = useOrgData(
		`org-form:${feature}`,
		async (session) => {
			const { ready, notes } = partitionOrgs(session.orgs, [feature])
			return { orgs: ready, notes, initial: (await defaultOrg(ready))?.id }
		},
		[]
	)
	const [orgId, setOrgId] = useState<string>()
	useEffect(() => {
		if (!orgId && choices.data?.initial) setOrgId(choices.data.initial)
	}, [orgId, choices.data?.initial])
	const org = choices.data?.orgs.find((candidate) => candidate.id === orgId)
	return { choices, orgs: choices.data?.orgs ?? [], org, orgId, setOrgId }
}

type OrgForm = ReturnType<typeof useOrgForm>

/** What a form shows instead when the organizations couldn't be read. */
export function OrgFormError({ form }: { form: OrgForm }) {
	return (
		<List>
			<ErrorEmptyView
				error={form.choices.error}
				onRetry={form.choices.revalidate}
			/>
		</List>
	)
}

/** Picks the organization to create in, when there's more than one. */
export function OrgDropdown({
	orgs,
	value,
	onChange,
}: {
	orgs: readonly Org[]
	value: string | undefined
	onChange: (orgId: string) => void
}) {
	if (orgs.length < 2) return null
	return (
		<Form.Dropdown
			id="orgId"
			title="Organization"
			value={value}
			onChange={onChange}
		>
			{orgs.map((org) => (
				<Form.Dropdown.Item key={org.id} value={org.id} title={org.name} />
			))}
		</Form.Dropdown>
	)
}

/**
 * The form's footnote: that no organization can take it, and why each one
 * left out of the dropdown is, in the server's words.
 */
export function OrgFormFooter({
	form,
	none,
}: {
	form: OrgForm
	/** What to say when no organization can take it. */
	none: { title: string; text: string }
}) {
	const notes = form.choices.data?.notes ?? []
	return (
		<>
			{!form.choices.isLoading && form.orgs.length === 0 ? (
				<Form.Description title={none.title} text={none.text} />
			) : null}
			{notes.length > 0 ? (
				<Form.Description
					title="Not listed"
					text={notes.map((note) => note.message).join("\n")}
				/>
			) : null}
		</>
	)
}

/**
 * Creates something in `org` behind a progress toast. On success the toast
 * offers to open it in 53° and the form closes; on failure it says why.
 */
export async function createWithToast(
	org: Org,
	labels: { progress: string; done: string; failed: string },
	entity: GoEntity,
	create: (client: OrgClient) => Promise<{ id: string }>
): Promise<void> {
	const toast = await showToast({
		style: Toast.Style.Animated,
		title: labels.progress,
	})
	try {
		const created = await create(await actIn(org))
		await rememberOrg(org)
		const url = linkTo(org, entity, created.id)
		toast.style = Toast.Style.Success
		toast.title = labels.done
		toast.message = org.name
		toast.primaryAction = { title: "Open in 53°", onAction: () => open(url) }
		await popToRoot()
	} catch (error) {
		toast.style = Toast.Style.Failure
		toast.title = labels.failed
		toast.message = messageOf(error)
	}
}
