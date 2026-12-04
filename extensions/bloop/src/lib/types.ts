/** The shapes `bloop … --json` prints. Every date is ISO 8601 in UTC, like "2026-11-05T14:03:27Z". */

export type Category = "receipts" | "promotions" | "security" | "social" | "updates" | "newsletters" | "personal";

/** A role like "inbox" or "junk", or a custom folder's own name. */
export type MailboxName = "inbox" | "flagged" | "snoozed" | "drafts" | "sent" | "archive" | "all" | "junk" | string;

/** One email in a list. `id` is opaque, and changes when the email moves folders. */
export interface Email {
  id: string;
  account: string;
  mailbox: MailboxName;
  /** "Name <a@b.c>", or just "a@b.c". */
  from: string;
  to: string[];
  subject: string;
  date: string;
  unread: boolean;
  flagged: boolean;
  has_attachments: boolean;
  category: Category;
  labels: string[];
  preview: string;
  snoozed_until?: string;
}

/** `bloop read ID`. */
export interface FullEmail extends Omit<Email, "preview"> {
  cc: string[];
  text: string;
  attachments: string[];
}

/** One email of `bloop thread ID`: its own words in `text`, or only `preview` when the body didn't load. */
export interface ThreadEmail extends Omit<Email, "preview"> {
  text?: string;
  preview?: string;
}

export interface Account {
  email: string;
  name: string;
  account_name: string;
  provider: string;
  selected: boolean;
  unread_in_inbox: number;
}

export type FolderKind = "inbox" | "flagged" | "snoozed" | "drafts" | "sent" | "archive" | "all" | "junk" | "folder";

export interface AccountFolders {
  account: string;
  folders: { name: string; kind: FolderKind }[];
}

export interface Signatures {
  account: string;
  on_replies: string;
  signatures: { name: string; default: boolean; text: string; is_html: boolean; used_by_aliases: string[] }[];
}

export interface Template {
  template_id: string;
  name: string;
  subject: string;
  to: string[];
  cc: string[];
  bcc: string[];
  attachments: string[];
  fields: string[];
  from?: string;
  last_used?: string;
  preview: string;
}

export interface Templates {
  fields: { field: string; filled_with: string }[];
  templates: Template[];
}

/** `bloop follow-ups`: a sent email nobody has answered yet. */
export interface FollowUp extends Email {
  waiting_since: string;
}

/** `bloop outbox`: an email scheduled, sending, failed, or still in its Undo Send seconds. */
export interface OutboxEmail {
  outbox_id: string;
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  send_at: string;
  state: "failed" | "sending" | "scheduled" | "undo_send";
  attachments: string[];
  preview: string;
  failure?: string;
}

/** `bloop subscriptions`: a sender of newsletters or promotions. `sender` is what unsubscribe takes. */
export interface Subscription {
  sender: string;
  name: string;
  emails: number;
  opened: number;
  in_inbox: number;
  last_email: string;
  unsubscribed: boolean;
}
