import {
	Action,
	ActionPanel,
	Color,
	Icon,
	LaunchType,
	launchCommand,
	Widget,
} from "@raycast/api"
import { missionControl, withMoonshots } from "../data/records"
import { formatPercent } from "../lib/format"
import { fanOut, linkTo } from "../lib/session"
import { SignInWidgetAction, useWidgetData, WidgetEmptyState } from "./shared"

/**
 * The Moonshot and its live Missions in each organization, as gauges. Each
 * opens in 53°, where readings and check-ins happen.
 */
export default function MissionControlWidget() {
	const { data, isLoading, error, signedOut, revalidate } = useWidgetData(
		"widget:mission-control",
		(session) => fanOut(session, ["missions"], missionControl)
	)
	const multiple = data?.multipleOrgs ?? false
	const { controls, notes } = data
		? withMoonshots(data)
		: { controls: [], notes: [] }

	return (
		<Widget.Gauges
			isLoading={isLoading}
			actions={
				<ActionPanel>
					{signedOut ? <SignInWidgetAction onSignedIn={revalidate} /> : null}
					<Action
						title="Open Mission Control"
						icon={Icon.Rocket}
						onAction={() =>
							launchCommand({
								name: "mission-control",
								type: LaunchType.UserInitiated,
							})
						}
					/>
				</ActionPanel>
			}
		>
			{controls.flatMap(({ org, control }) => [
				<Widget.Gauges.Item
					key={`${org.id}:moonshot`}
					id={`${org.id}:moonshot`}
					title={control.moonshot.title}
					subtitle={multiple ? `Moonshot · ${org.name}` : "Moonshot"}
					fraction={control.progress ?? undefined}
					value={
						control.progress !== null ? formatPercent(control.progress) : "–"
					}
					color={Color.Orange}
					actions={
						<ActionPanel>
							<Action.OpenInBrowser
								title="Open in 53°"
								url={linkTo(org, "moonshots", control.moonshot.id)}
							/>
						</ActionPanel>
					}
				/>,
				...control.missions.map(({ mission, captain, progress }) => (
					<Widget.Gauges.Item
						key={`${org.id}:${mission.id}`}
						id={`${org.id}:${mission.id}`}
						title={mission.title}
						subtitle={
							[captain, multiple ? org.name : null]
								.filter(Boolean)
								.join(" · ") || undefined
						}
						fraction={progress ?? undefined}
						value={progress !== null ? formatPercent(progress) : "–"}
						actions={
							<ActionPanel>
								<Action.OpenInBrowser
									title="Open in 53°"
									url={linkTo(org, "missions", mission.id)}
								/>
							</ActionPanel>
						}
					/>
				)),
			])}
			<WidgetEmptyState
				error={error}
				signedOut={signedOut}
				empty="No Moonshot yet"
				notes={notes}
			/>
		</Widget.Gauges>
	)
}
