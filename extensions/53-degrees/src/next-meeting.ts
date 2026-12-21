import { open, showHUD, showToast, Toast } from "@raycast/api"
import { upcoming } from "./data/records"
import { messageOf } from "./lib/errors"
import { joinUrl, nextMeeting } from "./lib/records"
import { fanOut, linkTo, openSession } from "./lib/session"

/**
 * Opens the next meeting's join link straight away. A meeting held in person
 * opens in 53° instead, where its details are.
 */
export default async function NextMeeting() {
	try {
		const now = new Date()
		const session = await openSession({ interactive: true })
		const { results, notes } = await fanOut(session, ["meetings"], (client) =>
			upcoming(client, now)
		)
		const tagged = results.flatMap(({ org, data }) =>
			data.map((meeting) => ({ org, meeting }))
		)
		const next = nextMeeting(
			tagged.map((entry) => entry.meeting),
			now
		)
		const entry = tagged.find((candidate) => candidate.meeting === next)
		if (!entry) {
			if (notes.length > 0 && results.length === 0) {
				await showToast({
					style: Toast.Style.Failure,
					title: "Couldn't check your meetings",
					message: notes.map((note) => note.message).join(" "),
				})
				return
			}
			await showHUD("No upcoming meetings")
			return
		}
		const url = joinUrl(entry.meeting)
		if (url) {
			await open(url)
			await showHUD(`Joining ${entry.meeting.title}`)
		} else {
			await open(linkTo(entry.org, "meetingBookings", entry.meeting.id))
			await showHUD(`${entry.meeting.title} has no join link`)
		}
	} catch (error) {
		await showToast({
			style: Toast.Style.Failure,
			title: "Couldn't open your next meeting",
			message: messageOf(error),
		})
	}
}
