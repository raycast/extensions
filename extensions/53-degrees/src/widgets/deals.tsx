import {
	Action,
	ActionPanel,
	getPreferenceValues,
	Icon,
	LaunchType,
	launchCommand,
	Widget,
} from "@raycast/api"
import type { Deal, Org } from "../api/types"
import { dealStages, openDeals } from "../data/records"
import { endOfWeek, formatDay } from "../lib/dates"
import { formatAmount, formatCompact } from "../lib/format"
import { closingBy, pipelineByStage } from "../lib/records"
import { fanOut, linkTo, type Session } from "../lib/session"
import { SignInWidgetAction, useWidgetData, WidgetEmptyState } from "./shared"

type DealsWidgetPreferences = { dealsView?: "stages" | "closing" }

type OrgDeals = {
	org: Org
	deals: Deal[]
	stages: Awaited<ReturnType<typeof dealStages>>
}

async function load(session: Session) {
	return fanOut(session, ["deals"], async (client) => ({
		org: client.org,
		deals: await openDeals(client, true),
		stages: await dealStages(client),
	}))
}

function openDealsCommand() {
	return launchCommand({ name: "deals", type: LaunchType.UserInitiated })
}

/**
 * The person's open pipeline: its value by stage, or the deals expected to
 * close this week, as the widget's settings choose.
 */
export default function DealsWidget() {
	const view =
		getPreferenceValues<DealsWidgetPreferences>().dealsView ?? "stages"
	const { data, isLoading, error, signedOut, revalidate } = useWidgetData(
		"widget:deals",
		load
	)
	const now = new Date()
	const perOrg: OrgDeals[] = (data?.results ?? []).map(
		({ data: value }) => value
	)
	const multiple = data?.multipleOrgs ?? false
	const notes = data?.notes ?? []

	const actions = (
		<ActionPanel>
			{signedOut ? <SignInWidgetAction onSignedIn={revalidate} /> : null}
			<Action
				title="Open Deals"
				icon={Icon.Coins}
				onAction={openDealsCommand}
			/>
		</ActionPanel>
	)
	const empty = (title: string) => (
		<WidgetEmptyState
			error={error}
			signedOut={signedOut}
			empty={title}
			notes={notes}
		/>
	)

	if (view === "closing") {
		const closing = perOrg.flatMap(({ org, deals }) =>
			deals.map((deal) => ({ ...deal, org }))
		)
		const thisWeek = closingBy(closing, now, endOfWeek(now))
		return (
			<Widget.List
				isLoading={isLoading}
				layout={Widget.List.Layout.Rows}
				actions={actions}
			>
				{thisWeek.map((deal) => (
					<Widget.List.Item
						key={`${deal.org.id}:${deal.id}`}
						id={`${deal.org.id}:${deal.id}`}
						icon={Icon.Coins}
						title={deal.name}
						subtitle={deal.deadline ? formatDay(deal.deadline, now) : undefined}
						accessories={[
							...(deal.value !== null
								? [{ text: formatAmount(deal.value) }]
								: []),
							...(multiple ? [{ text: deal.org.name }] : []),
						]}
						actions={
							<ActionPanel>
								<Action.OpenInBrowser
									title="Open in 53°"
									url={linkTo(deal.org, "deals", deal.id)}
								/>
							</ActionPanel>
						}
					/>
				))}
				{empty("No deals closing this week")}
			</Widget.List>
		)
	}

	const totals = perOrg.flatMap(({ org, deals, stages }) =>
		pipelineByStage(deals, stages).map((total) => ({ org, total }))
	)
	const sum = totals.reduce((all, { total }) => all + total.value, 0)
	return (
		<Widget.Stats isLoading={isLoading} actions={actions}>
			{totals.map(({ org, total }) => (
				<Widget.Stats.Item
					key={`${org.id}:${total.stageId}`}
					id={`${org.id}:${total.stageId}`}
					title={multiple ? `${total.name} · ${org.name}` : total.name}
					value={formatCompact(total.value)}
					fraction={sum > 0 ? total.value / sum : undefined}
					tooltip={`${total.count} ${total.count === 1 ? "deal" : "deals"}, ${formatAmount(total.value)}`}
					actions={
						<ActionPanel>
							<Action
								title="Open Deals"
								icon={Icon.Coins}
								onAction={openDealsCommand}
							/>
						</ActionPanel>
					}
				/>
			))}
			{empty("No open deals")}
		</Widget.Stats>
	)
}
