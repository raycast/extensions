import { getApplications, open } from "@raycast/api";
import { execFile } from "node:child_process";
import path from "node:path";
import { addressParser } from "postal-mime";

const BUNDLE_ID = "com.freron.MailMate";

/** The Message-ID without its angle brackets. */
export const bareMessageId = (id: string) => id.trim().replace(/^<|>$/g, "");
/** A `message:` link that MailMate opens at the message. */
export const messageUrl = (id: string) => `message://${encodeURIComponent(`<${bareMessageId(id)}>`)}`;
/** A link that shows MailMate's main window searching for `text`. */
export const quickSearchUrl = (text: string) => `mlmt:quicksearch?string=${encodeURIComponent(text)}`;
/** The subject of an answer: "Re: " in front, unless it is there already. */
export const replySubject = (subject: string) =>
  /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;
const addresses = (text: string) =>
  addressParser(text, { flatten: true }).map(({ name = "", address = "" }) => ({ name, address }));
const EMAIL = /^[^\s@<>]+@[^\s@<>]+$/;
/**
 * Splits "a@example.com, b@example.com; c@example.com" into addresses. A name in quotes can hold a comma:
 * `"Doe, Jane" <jane@example.com>` stays one address.
 */
export const splitAddresses = (text = "") =>
  addresses(text).map(({ name, address }) => (name ? `"${name.replace(/["\\]/g, "\\$&")}" <${address}>` : address));
/**
 * The first part of `text` that is not an email address, or `undefined`. A name with "@" must be in quotes: in
 * "a@x b@y" the second address would otherwise become the name of the first.
 */
export const badAddress = (text = "") =>
  addresses(text).find(
    ({ name, address }) => !EMAIL.test(address) || (name.includes("@") && !text.includes(`"${name}"`)),
  );

export type Draft = {
  to?: string[];
  cc?: string[];
  bcc?: string[];
  subject?: string;
  /** Markdown. */
  body?: string;
  attachments?: string[];
  /** Message-ID of the message this one answers. */
  inReplyTo?: string;
};

/** One line: line breaks and other control characters would let a received message add headers to the reply. */
const oneLine = (text: string) => text.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim();

/**
 * Arguments for `emate mailto`. The message is never sent: there is no `--send-now`. Every value is joined to its
 * option with `=`, so that a value that starts with `-` (a subject such as "--send-now") stays a value, and "--" ends
 * the options before the attachments.
 */
export function emateArguments(draft: Draft): string[] {
  const args = ["mailto", "--markup=markdown"];
  for (const key of ["to", "cc", "bcc"] as const) {
    for (const address of draft[key] ?? []) if (oneLine(address)) args.push(`--${key}=${oneLine(address)}`);
  }
  if (draft.subject) args.push(`--subject=${oneLine(draft.subject)}`);
  const id = `<${bareMessageId(draft.inReplyTo ?? "")}>`;
  // A Message-ID has no spaces. Without a usable one, the reply only loses its place in the thread.
  if (/^<[^\s\p{Cc}<>]+>$/u.test(id)) {
    args.push(`--header=In-Reply-To: ${id}`, `--header=References: ${id}`);
  }
  const files = (draft.attachments ?? []).filter(Boolean);
  return files.length > 0 ? [...args, "--", ...files] : args;
}

async function mailMatePath(): Promise<string> {
  const app = (await getApplications()).find((a) => a.bundleId === BUNDLE_ID);
  if (!app) throw new Error("MailMate is not installed. Install it from freron.com.");
  return app.path;
}

/** Opens the message in a MailMate window, even when another app handles `message:` links. */
export async function openInMailMate(messageId: string) {
  await mailMatePath();
  await open(messageUrl(messageId), BUNDLE_ID);
}

export async function quickSearchInMailMate(text: string) {
  await mailMatePath();
  await open(quickSearchUrl(text), BUNDLE_ID);
}

/** Runs a program with `input` as its standard input. Fails with what the program wrote to standard error, if any. */
export const runWithInput = (file: string, args: string[], input: string) =>
  new Promise<void>((resolve, reject) => {
    let inputError: Error | undefined;
    const child = execFile(file, args, { timeout: 30_000 }, (error, _out, stderr) => {
      const failure = error ? new Error(stderr.trim() || error.message) : inputError;
      if (failure) reject(failure);
      else resolve();
    });
    // Without a listener, a program that stops before it reads the input (EPIPE) would crash the command.
    child.stdin?.on("error", (error) => (inputError = error));
    child.stdin?.end(input);
  });

/** Opens a new message in MailMate with the draft's fields. MailMate does not send it. */
export async function composeInMailMate(draft: Draft) {
  const emate = path.join(await mailMatePath(), "Contents", "Resources", "emate");
  await runWithInput(emate, emateArguments(draft), draft.body ?? "");
}
