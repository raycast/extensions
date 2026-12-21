import { ActionPanel, Color, Icon, List } from "@raycast/api"
import { getProgressIcon } from "@raycast/utils"
import {
	ErrorEmptyView,
	NotesEmptyView,
	NotesSection,
	OpenActions,
} from "./components/shared"
import { missionControl, withMoonshots } from "./data/records"
import { useOrgData } from "./hooks/use-org-data"
import { formatDay } from "./lib/dates"
import { formatAmount, formatPercent } from "./lib/format"
import { missionStateLabel } from "./lib/records"
import { fanOut, linkTo } from "./lib/session"

// A ring filled to how far it has come; an empty one before any reading.
function progressIcon(fraction: number | null) {
	return getProgressIcon(fraction ?? 0, Color.Orange)
}

/**
 * The Moonshot and up to three live Missions in each organization, with
 * progress and captain. Readings and check-ins happen in 53°.
 */
export default function MissionControl() {
	const { data, isLoading, error, revalidate } = useOrgData(
		"mission-control",
		(session) => fanOut(session, ["missions"], missionControl),
		[]
	)
	const now = new Date()
	const { controls, notes } = data
		? withMoonshots(data)
		: { controls: [], notes: [] }

	return (
		<List isLoading={isLoading}>
			{error && !data ? (
				<ErrorEmptyView error={error} onRetry={revalidate} />
			) : (
				<NotesEmptyView title="No Moonshot yet" notes={notes} />
			)}
			{controls.map(({ org, control }) => {
				const { moonshot } = control
				return (
					<List.Section key={org.id} title={org.name}>
						<List.Item
							icon={progressIcon(control.progress)}
							title={moonshot.title}
							subtitle={
								moonshot.currentValue !== null
									? `${formatAmount(moonshot.currentValue)} of ${formatAmount(moonshot.targetValue)} ${moonshot.unit}`.trim()
									: undefined
							}
							accessories={[
								{ tag: { value: "Moonshot", color: Color.Orange } },
								...(control.progress !== null
									? [{ text: formatPercent(control.progress) }]
									: []),
								{
									icon: Icon.Flag,
									text: formatDay(moonshot.targetDate, now),
									tooltip: "Target date",
								},
							]}
							actions={
								<ActionPanel>
									<OpenActions url={linkTo(org, "moonshots", moonshot.id)} />
								</ActionPanel>
							}
						/>
						{control.missions.map(({ mission, captain, progress }) => (
							<List.Item
								key={mission.id}
								icon={progressIcon(progress)}
								title={mission.title}
								subtitle={mission.outcome}
								accessories={[
									...(captain
										? [{ icon: Icon.Person, text: captain, tooltip: "Captain" }]
										: []),
									...(progress !== null
										? [{ text: formatPercent(progress) }]
										: []),
									{ tag: missionStateLabel(mission.state) },
								]}
								actions={
									<ActionPanel>
										<OpenActions url={linkTo(org, "missions", mission.id)} />
									</ActionPanel>
								}
							/>
						))}
					</List.Section>
				)
			})}
			{controls.length > 0 ? <NotesSection notes={notes} /> : null}
		</List>
	)
}
