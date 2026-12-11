import { open, showHUD } from "@raycast/api";

import { forEachMailbox } from "./lib/concurrency";
import { showFailureHUD } from "./lib/errors";
import { collect, listMailboxes, type MailboxRef } from "./lib/mail";
import { joinable, upcoming, type Meeting } from "./lib/meetings";
import type { PermissionId } from "./lib/permission";
import { openSession, type Session } from "./lib/session";

const LOOK_BACK_MS = 12 * 60 * 60 * 1000;
const LOOK_AHEAD_DAYS = 7;
const LOOK_AHEAD_MS = LOOK_AHEAD_DAYS * 24 * 60 * 60 * 1000;

async function upcomingMeetings(
  session: Session,
  mailboxes: readonly MailboxRef[],
  now: number,
): Promise<readonly Meeting[]> {
  const events = await forEachMailbox(mailboxes, (mailbox) =>
    collect(
      session.client.calendar.events.listAutoPaginating({
        mailbox: mailbox.email,
        from: new Date(now - LOOK_BACK_MS).toISOString(),
        to: new Date(now + LOOK_AHEAD_MS).toISOString(),
        expand: true,
        limit: 100,
      }),
    ),
  );
  return upcoming(events.flat(), now);
}

function formatStart(start: number): string {
  return new Date(start).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
}

export default async function Command(): Promise<void> {
  let permission: PermissionId = "mail_read";
  try {
    const session = await openSession("join-next-meeting");
    const mailboxes = await listMailboxes(session.client);
    permission = "calendar_read";
    const now = Date.now();
    const meetings = await upcomingMeetings(session, mailboxes, now);
    const current = joinable(meetings, now);
    if (current) {
      await open(current.url);
      await showHUD(`Joining ${current.title}`);
      return;
    }
    const next = meetings[0];
    await showHUD(
      next
        ? `Next: ${next.title} at ${formatStart(next.start)}`
        : `No meeting with a video link in the next ${LOOK_AHEAD_DAYS} days`,
    );
  } catch (error) {
    await showFailureHUD("Could not find your next meeting", error, permission);
  }
}
