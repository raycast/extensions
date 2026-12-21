import { upcoming } from "../data/records"
import { aiFanOut, leftOut } from "../lib/ai"
import { joinUrl } from "../lib/records"

type Input = {
	/** How many to return, soonest first. 10 when left out. */
	limit?: number
}

/** The person's upcoming meetings, soonest first, with their join links. */
export default async function upcomingMeetings(input: Input) {
	const now = new Date()
	const result = await aiFanOut(["meetings"], async (client) =>
		(await upcoming(client, now)).map((meeting) => ({
			title: meeting.title,
			start: meeting.start,
			end: meeting.end,
			guest: meeting.guest.name ?? meeting.guest.email,
			location: meeting.location.label,
			joinUrl: joinUrl(meeting),
			organization: client.org.name,
			url: client.link("meetingBookings", meeting.id),
		}))
	)
	return {
		meetings: result.results
			.flatMap(({ data }) => data)
			.sort((a, b) => a.start.localeCompare(b.start))
			.slice(0, input.limit ?? 10),
		notIncluded: leftOut(result),
	}
}
