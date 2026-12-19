import { BrowserExtension, Clipboard, environment, showHUD } from "@raycast/api";
import type { InboxFullMessage } from "shipmail";

import { forEachMailbox } from "./concurrency";
import { focusedTabUrl, loginCodeOf, tabSiteOf, type LoginCode, type TabSite } from "./login-code-choice";
import { listMailboxes, newestFirst, type MailboxRef } from "./mail";
import type { Session } from "./session";

export const LOGIN_CODE_WINDOW_MINUTES = 15;
const WINDOW_MS = LOGIN_CODE_WINDOW_MINUTES * 60 * 1000;

async function messagesSince(session: Session, mailbox: MailboxRef, after: string): Promise<InboxFullMessage[]> {
  const messages: InboxFullMessage[] = [];
  let cursor: string | undefined;
  do {
    const page = await session.client.mailboxes.listInboxMessages(mailbox.id, { after, limit: 50, cursor });
    messages.push(...page.data);
    cursor = page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
  } while (cursor);
  return messages;
}

export async function recentLoginCodes(session: Session, now = Date.now()): Promise<readonly LoginCode[]> {
  const mailboxes = await listMailboxes(session.client);
  const after = new Date(now - WINDOW_MS).toISOString();
  const pages = await forEachMailbox(mailboxes, async (mailbox) => ({
    mailbox,
    messages: await messagesSince(session, mailbox, after),
  }));
  const codes = pages.flatMap(({ mailbox, messages }) =>
    messages.flatMap((message) => loginCodeOf(message, mailbox) ?? []),
  );
  return newestFirst(codes, (code) => code.receivedAt);
}

export async function focusedTabSite(): Promise<TabSite | null> {
  if (!environment.canAccess(BrowserExtension)) return null;
  const tabs = await BrowserExtension.getTabs();
  const several = tabs.filter((tab) => tab.active).length > 1;
  // Without a tab ID, Raycast reads the active tab of the focused window.
  const focusedTitle = several
    ? await BrowserExtension.getContent({ format: "text", cssSelector: "title" }).catch(() => null)
    : null;
  const url = focusedTabUrl(tabs, focusedTitle);
  return url ? tabSiteOf(url) : null;
}

export async function copyLoginCode(code: LoginCode): Promise<void> {
  await Clipboard.copy(code.code, { concealed: true });
  await showHUD(`Copied the login code from ${code.sender}`);
}
