import { ActionPanel, Icon, List } from "@raycast/api"
import { MeetingActions } from "./components/meeting-actions"
import {
	ErrorEmptyView,
	NotesEmptyView,
	NotesSection,
	orgTag,
} from "./components/shared"
import { upcoming } from "./data/records"
import { useOrgData } from "./hooks/use-org-data"
import { formatDay, formatTime } from "./lib/dates"
import { joinUrl } from "./lib/records"
import { fanOut } from "./lib/session"

/** The person's upcoming meetings across every organization, by day. */
export default function Meetings() {
	const { data, isLoading, error, revalidate } = useOrgData(
		"meetings",
		(session) =>
			fanOut(session, ["meetings"], (client) => upcoming(client, new Date())),
		[]
	)
	const now = new Date()
	const multiple = data?.multipleOrgs ?? false
	const meetings = (data?.results ?? [])
		.flatMap(({ org, data: rows }) => rows.map((meeting) => ({ org, meeting })))
		.sort((a, b) => a.meeting.start.localeCompare(b.meeting.start))

	const days = new Map<string, typeof meetings>()
	for (const entry of meetings) {
		const day = formatDay(entry.meeting.start, now)
		days.set(day, [...(days.get(day) ?? []), entry])
	}

	return (
		<List isLoading={isLoading} searchBarPlaceholder="Filter meetings">
			{error && !data ? (
				<ErrorEmptyView error={error} onRetry={revalidate} />
			) : (
				<NotesEmptyView
					title="No upcoming meetings"
					notes={data?.notes ?? []}
				/>
			)}
			{[...days].map(([day, entries]) => (
				<List.Section key={day} title={day}>
					{entries.map(({ org, meeting }) => (
						<List.Item
							key={`${org.id}:${meeting.id}`}
							icon={joinUrl(meeting) ? Icon.Video : Icon.Calendar}
							title={meeting.title}
							subtitle={meeting.guest.name ?? meeting.guest.email}
							accessories={[
								...orgTag(org, multiple),
								{
									text: `${formatTime(meeting.start)} – ${formatTime(meeting.end)}`,
								},
							]}
							actions={
								<ActionPanel>
									<MeetingActions org={org} meeting={meeting} />
								</ActionPanel>
							}
						/>
					))}
				</List.Section>
			))}
			{meetings.length > 0 ? <NotesSection notes={data?.notes ?? []} /> : null}
		</List>
	)
}
