import { missionControl, withMoonshots } from "../data/records"
import { aiFanOut } from "../lib/ai"
import { missionStateLabel } from "../lib/records"

/**
 * The Moonshot and its live Missions in every organization where Raycast AI
 * is available: how far each has come, its captain and its state. Progress
 * is a fraction from 0 to 1, or null before any reading.
 */
export default async function missionControlSummary() {
	const result = await aiFanOut(["missions"], missionControl)
	const { controls, notes } = withMoonshots(result)
	return {
		organizations: controls.map(({ org, control }) => ({
			organization: org.name,
			moonshot: {
				title: control.moonshot.title,
				progress: control.progress,
				current: control.moonshot.currentValue,
				target: control.moonshot.targetValue,
				unit: control.moonshot.unit,
				targetDate: control.moonshot.targetDate,
			},
			liveMissions: control.missions.map(({ mission, captain, progress }) => ({
				title: mission.title,
				outcome: mission.outcome,
				state: missionStateLabel(mission.state),
				captain,
				progress,
				projectsClosed: mission.projectsClosed,
				projectsTotal: mission.projectsTotal,
			})),
		})),
		notIncluded: notes.map((note) => note.message),
	}
}
