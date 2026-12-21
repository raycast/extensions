import { ActionPanel, Icon, List } from "@raycast/api"
import { useState } from "react"
import {
	ErrorEmptyView,
	NotesEmptyView,
	NotesSection,
	OpenActions,
	orgTag,
} from "./components/shared"
import { openDeals } from "./data/records"
import { useOrgData } from "./hooks/use-org-data"
import { formatDay } from "./lib/dates"
import { formatAmount } from "./lib/format"
import { sortByCloseDate } from "./lib/records"
import { fanOut, linkTo } from "./lib/session"

type Scope = "mine" | "all"

/**
 * Open deals across every organization, the person's own by default, with
 * stage, value and expected close date. Editing a deal, moving its stage or
 * closing it happens in 53°.
 */
export default function Deals() {
	const [scope, setScope] = useState<Scope>("mine")
	const { data, isLoading, error, revalidate } = useOrgData(
		"deals",
		(session, current: Scope) =>
			fanOut(session, ["deals"], (client) =>
				openDeals(client, current === "mine")
			),
		[scope]
	)
	const now = new Date()
	const multiple = data?.multipleOrgs ?? false
	const deals = sortByCloseDate(
		(data?.results ?? []).flatMap(({ org, data: rows }) =>
			rows.map((deal) => ({ ...deal, org }))
		)
	)

	return (
		<List
			isLoading={isLoading}
			searchBarPlaceholder="Search deals"
			searchBarAccessory={
				<List.Dropdown
					tooltip="Which deals"
					value={scope}
					onChange={(value) => setScope(value as Scope)}
				>
					<List.Dropdown.Item value="mine" title="My open deals" />
					<List.Dropdown.Item value="all" title="All open deals" />
				</List.Dropdown>
			}
		>
			{error && !data ? (
				<ErrorEmptyView error={error} onRetry={revalidate} />
			) : (
				<NotesEmptyView
					title={
						scope === "mine" ? "No open deals assigned to you" : "No open deals"
					}
					notes={data?.notes ?? []}
				/>
			)}
			{deals.map((deal) => (
				<List.Item
					key={`${deal.org.id}:${deal.id}`}
					icon={Icon.Coins}
					title={deal.name}
					subtitle={deal.stage ?? undefined}
					keywords={[deal.stage ?? "", deal.org.name]}
					accessories={[
						...orgTag(deal.org, multiple),
						...(deal.value !== null
							? [{ text: formatAmount(deal.value) }]
							: []),
						deal.deadline
							? {
									icon: Icon.Calendar,
									text: formatDay(deal.deadline, now),
									tooltip: "Expected close date",
								}
							: { text: "No close date" },
					]}
					actions={
						<ActionPanel>
							<OpenActions url={linkTo(deal.org, "deals", deal.id)} />
						</ActionPanel>
					}
				/>
			))}
			{deals.length > 0 ? <NotesSection notes={data?.notes ?? []} /> : null}
		</List>
	)
}
