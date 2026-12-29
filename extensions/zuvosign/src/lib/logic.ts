/**
 * The plain logic of the extension, without Raycast.
 */
import { createHash } from "node:crypto";

export const API = "https://api.zuvosign.com/v1";
export const APP = "https://zuvosign.com";
export const VERSION = "1.0.0";
export const MAX_MB = 25;

/** The words and keys that differ between macOS and Windows. */
export const words = (platform: string) =>
  platform === "win32"
    ? { files: "File Explorer", secondKeys: "Ctrl Shift Enter" }
    : { files: "Finder", secondKeys: "⌘⇧↵" };

const KEY = /^zs_(test|live)_[a-z2-9]{12}_[A-Za-z0-9]{40}$/;
const EMAIL =
  /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export type Status = "draft" | "sent" | "completed" | "declined" | "voided" | "expired";
export interface Envelope {
  id: string;
  title: string;
  status: Status;
  created_at: string;
  sent_at: string | null;
  completed_at: string | null;
  recipients: { id: string; name: string; email: string; role: string; status?: string }[];
}
/** One page of GET /v1/envelopes. */
export interface EnvelopePage {
  data: Envelope[];
  has_more: boolean;
  next_cursor: string | null;
}
export interface Signer {
  name: string;
  email: string;
}

export const validKey = (k: string) => KEY.test(k.trim());
export const isTestKey = (k: string) => k.trim().startsWith("zs_test_");

/**
 * A short fingerprint of the key, so that lists cached for one key or account are never shown for another.
 * It is a one way hash: the key cannot be read from it.
 */
export const keyPrint = (k: string) => createHash("sha256").update(k.trim()).digest("hex").slice(0, 16);

/** What the toast says after sending or reminding. A test key never sends an email. */
export const sentWords = (k: string) =>
  isTestKey(k)
    ? {
        sent: "Test request made",
        sentLine: "This is a test key, so nobody was emailed.",
        reminded: "Test reminder made",
        remindedLine: "This is a test key, so nobody was emailed.",
      }
    : {
        sent: "Sent for signature",
        sentLine: "ZuvoSign emailed it to the people who sign.",
        reminded: "Reminder sent",
        remindedLine: "",
      };

/** Words for each status, the same as the website's. */
export const STATUS: Record<Status, { label: string; tone: "blue" | "green" | "red" | "grey" }> = {
  draft: { label: "Draft", tone: "grey" },
  sent: { label: "Waiting", tone: "blue" },
  completed: { label: "Completed", tone: "green" },
  declined: { label: "Declined", tone: "red" },
  voided: { label: "Revoked", tone: "red" },
  expired: { label: "Expired", tone: "red" },
};
export const statusOf = (s: string) => STATUS[(s in STATUS ? s : "sent") as Status];

/** "harbor-lane_lease.pdf" becomes "harbor lane lease". */
export function titleFromPath(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? "";
  return (
    base
      .replace(/\.pdf$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 150) || "Document"
  );
}

export function isPdf(bytes: Uint8Array): boolean {
  const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
  return head.includes("%PDF-");
}

/** What the form says is wrong, field by field. */
export function checkForm(v: {
  file?: string;
  title: string;
  signers: Signer[];
  message?: string;
}): Record<string, string> {
  const e: Record<string, string> = {};
  if (!v.file) e.file = "Choose a PDF.";
  const title = v.title.trim();
  if (!title) e.title = "Give the document a title.";
  else if (title.length > 150) e.title = "At most 150 characters.";
  const people = v.signers.filter((s) => s.name.trim() || s.email.trim());
  if (!people.length) e.name1 = "Add the person who signs.";
  const seen = new Set<string>();
  v.signers.forEach((s, i) => {
    if (!s.name.trim() && !s.email.trim()) return;
    if (s.name.trim().length < 2) e[`name${i + 1}`] = "Type the person's name.";
    const em = s.email.trim().toLowerCase();
    if (!EMAIL.test(em)) e[`email${i + 1}`] = "Check this email address.";
    else if (seen.has(em)) e[`email${i + 1}`] = "This address is already in the list.";
    seen.add(em);
  });
  if ((v.message ?? "").length > 2000) e.message = "At most 2,000 characters.";
  return e;
}

/** The JSON part of POST /v1/envelopes. send: sent now with a box and a date per signer on the last page. */
export function envelopeData(v: { title: string; signers: Signer[]; message?: string }, send: boolean) {
  const recipients = v.signers
    .filter((s) => s.name.trim() && s.email.trim())
    .map((s) => ({ name: s.name.trim(), email: s.email.trim().toLowerCase(), role: "signer" as const }));
  return {
    title: v.title.trim(),
    recipients,
    send,
    ...(v.message?.trim() ? { message: v.message.trim() } : {}),
    ...(send ? { auto_fields: "last_page" as const } : {}),
  };
}

/** The website's page for an API id env_<32 hex>. */
export function appLink(id: string, draft = false): string {
  const m = /^env_([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/.exec(id);
  if (!m) return `${APP}/app/documents`;
  const uuid = m.slice(1).join("-");
  return draft ? `${APP}/app/send?id=${uuid}&step=2` : `${APP}/app/documents?id=${uuid}`;
}

/** An API error as one line that starts with the status. */
export function errorLine(status: number, body: unknown): string {
  const m = (body as { error?: { message?: unknown } } | null)?.error?.message;
  return `[${status}] ${typeof m === "string" && m ? m.slice(0, 300) : "ZuvoSign answered with an error."}`;
}

/** A safe file name for the signed copy. */
export function downloadName(title: string): string {
  const n = [...title]
    .filter((c) => {
      const p = c.codePointAt(0) ?? 0;
      // No control characters, no direction marks, nothing a file system refuses.
      return (
        p > 0x1f &&
        p !== 0x7f &&
        !(p >= 0x202a && p <= 0x202e) &&
        !(p >= 0x2066 && p <= 0x2069) &&
        !'<>:"/\\|?*'.includes(c)
      );
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  return `${n || "document"} (signed).pdf`;
}

/** Who still has to act, for the list's subtitle. */
export function waitingFor(e: Envelope): string {
  const left = e.recipients.filter((r) => r.role !== "cc" && r.status !== "signed" && r.status !== "reassigned");
  if (e.status !== "sent" || !left.length) return "";
  return left.length === 1 ? left[0].name : `${left[0].name} and ${left.length - 1} more`;
}
