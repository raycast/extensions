import { ActionPanel, Icon, type LaunchProps, List } from "@raycast/api"
import { useState } from "react"
import {
	ErrorEmptyView,
	NotesEmptyView,
	NotesSection,
	OpenActions,
	orgTag,
} from "./components/shared"
import { search } from "./data/records"
import { useOrgData } from "./hooks/use-org-data"
import { kindLabel, searchTarget } from "./lib/records"
import { fanOut, linkTo } from "./lib/session"

const KIND_ICONS: Record<string, Icon> = {
	task: Icon.CheckCircle,
	project: Icon.Folder,
	person: Icon.Person,
	company: Icon.Building,
	deal: Icon.Coins,
	proposal: Icon.Document,
	doc: Icon.Document,
}

/**
 * Searches records by name in every organization. Works as a fallback
 * command too: "Search 53° for …" starts with the root search text.
 */
export default function Search(
	props: LaunchProps<{ arguments: { query?: string } }>
) {
	const [query, setQuery] = useState(
		props.fallbackText ?? props.arguments.query ?? ""
	)
	const trimmed = query.trim()
	const { data, isLoading, error, revalidate } = useOrgData(
		"search",
		(session, text: string) =>
			fanOut(session, [], (client) => search(client, text)),
		[trimmed],
		{ execute: trimmed.length > 0 }
	)

	const results = trimmed
		? (data?.results ?? []).flatMap(({ org, data: rows }) =>
				rows.map((row) => ({ org, row }))
			)
		: []
	const multiple = data?.multipleOrgs ?? false

	return (
		<List
			isLoading={isLoading}
			searchText={query}
			onSearchTextChange={setQuery}
			searchBarPlaceholder="Search tasks, contacts, deals, projects and docs"
			throttle
			filtering={false}
		>
			{!trimmed ? (
				<List.EmptyView
					icon={Icon.MagnifyingGlass}
					title="Search 53°"
					description="Type a name to search across your organizations."
				/>
			) : error && !data ? (
				<ErrorEmptyView error={error} onRetry={revalidate} />
			) : (
				<NotesEmptyView title="No matches" notes={data?.notes ?? []} />
			)}
			{results.map(({ org, row }) => {
				const target = searchTarget(row)
				const url = target ? linkTo(org, target.entity, target.id) : row.url
				return (
					<List.Item
						key={`${org.id}:${row.id}`}
						icon={KIND_ICONS[row.kind] ?? Icon.Dot}
						title={row.title}
						accessories={[
							...orgTag(org, multiple),
							{ text: kindLabel(row.kind) },
						]}
						actions={
							<ActionPanel>
								<OpenActions url={url} />
							</ActionPanel>
						}
					/>
				)
			})}
			{results.length > 0 ? <NotesSection notes={data?.notes ?? []} /> : null}
		</List>
	)
}
