import { Action, Icon, Keyboard } from "@raycast/api"
import type { Meeting, Org } from "../api/types"
import { joinUrl } from "../lib/records"
import { linkTo } from "../lib/session"

/**
 * A meeting's actions: join, copy or paste its link when it's held online,
 * and open it in 53°.
 */
export function MeetingActions({
	org,
	meeting,
}: {
	org: Org
	meeting: Meeting
}) {
	const join = joinUrl(meeting)
	const inApp = linkTo(org, "meetingBookings", meeting.id)
	return (
		<>
			{join ? (
				<>
					<Action.OpenInBrowser
						title="Join Meeting"
						icon={Icon.Video}
						url={join}
					/>
					<Action.CopyToClipboard
						title="Copy Meeting Link"
						content={join}
						shortcut={Keyboard.Shortcut.Common.Copy}
					/>
					<Action.Paste
						title="Paste Meeting Link"
						content={join}
						shortcut={{
							macOS: { modifiers: ["cmd", "shift"], key: "v" },
							Windows: { modifiers: ["ctrl", "shift"], key: "v" },
						}}
					/>
				</>
			) : null}
			<Action.OpenInBrowser
				title="Open in 53°"
				url={inApp}
				shortcut={Keyboard.Shortcut.Common.Open}
			/>
		</>
	)
}
