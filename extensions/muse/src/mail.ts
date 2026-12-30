import { runAppleScript } from "@raycast/utils";
import { isAbsolute } from "node:path";
import { assistant } from "./assistant";

export type MailMessage = {
  from: string;
  to: string;
  subject: string;
  body: string;
  attachment?: string;
};

// Only these fixed messages are safe to include in a user-initiated error report.
export class MailError extends Error {}

export class DeliveryUnknown extends MailError {
  constructor() {
    super("Check Mail’s Outbox and Sent folders before retrying to avoid duplicates.");
  }
}

function isAddress(address: string) {
  const [local, domain, extra] = address.split("@");
  return (
    address.length <= 254 &&
    local.length <= 64 &&
    local.split(".").every((part) => /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+$/i.test(part)) &&
    extra === undefined &&
    domain?.includes(".") &&
    domain.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
  );
}

export function validateAddresses(from: string, to: string): string | undefined {
  if (!isAddress(from)) return "Enter one sender address from Apple Mail without a display name.";
  if (!isAddress(to) || !assistant.recipientPattern.test(to)) {
    return assistant.recipientHint;
  }
}

function mailScript(input: MailMessage & { startedAt?: number }) {
  // runAppleScript sends the script over stdin, keeping private data out of process arguments.
  // The Base64 alphabet cannot break out of the quoted string, even when the selection contains code.
  const payload = Buffer.from(JSON.stringify(input)).toString("base64");
  return `
ObjC.import("Foundation");
function hasSender(mail, address) {
  // Ask Mail for the enabled accounts' addresses in one Apple event where supported.
  try {
    const groups = mail.accounts.whose({ enabled: true }).emailAddresses();
    if (Array.isArray(groups) && groups.every(Array.isArray)) return groups.some(group => group.includes(address));
  } catch (error) {
    // Only unsupported queries should trigger another lookup. Never rescan after a timeout.
    if (!(error instanceof TypeError) && ![-1708, -1728, -1700].includes(error.errorNumber)) throw error;
  }
  return mail.accounts().some(a => a.enabled() && a.emailAddresses().includes(address));
}

function run() {
  const bytes = $.NSData.alloc.initWithBase64EncodedStringOptions("${payload}", 0);
  const input = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(bytes, $.NSUTF8StringEncoding)));
  let previous = input.startedAt;
  const timings = [];
  function mark(phase) {
    if (!previous) return;
    const now = Date.now();
    timings.push("MUSE_TIME " + phase + " " + Math.max(0, now - previous));
    previous = now;
  }
  let draft;
  let attempted = false;
  try {
    const mail = Application("com.apple.mail");
    mark("startup");
    const enabled = hasSender(mail, input.from);
    mark("account");
    if (!enabled) return "account";

    const outgoing = mail.OutgoingMessage({ visible: false, sender: input.from, subject: input.subject, content: input.body });
    mail.outgoingMessages.push(outgoing);
    draft = outgoing;
    mark("draft");
    draft.toRecipients.push(mail.ToRecipient({ address: input.to }));
    mark("recipient");
    if (input.attachment) {
      // An existing signature image could otherwise mask a failed PNG insertion.
      if (draft.content.attachments.length !== 0) return "attachment";
      const image = mail.Attachment({ fileName: Path(input.attachment) });
      try {
        // Scope the image to the final blank paragraph so it stays below the request.
        draft.content.paragraphs.at(-1).attachments.push(image);
      } catch (error) {
        // Some Mail versions may reject paragraph-level insertion. Never add a second copy.
        if (![-1708, -1728, -10024].includes(error.errorNumber) || draft.content.attachments.length !== 0) throw error;
        mark("fallback");
        draft.content.attachments.push(image);
      }
      mark("attachment");
    }

    if (draft.content.attachments.length !== (input.attachment ? 1 : 0)) return "attachment";
    const sender = draft.sender();
    if ((sender !== input.from && mail.extractAddressFrom(sender) !== input.from) ||
        draft.toRecipients.length !== 1 || draft.toRecipients[0].address() !== input.to ||
        draft.ccRecipients.length !== 0 || draft.bccRecipients.length !== 0) return "envelope";

    mark("verification");
    attempted = true;
    const result = draft.send();
    mark("send");
    return result === true ? "accepted" : "unknown";
  } catch (error) {
    if (attempted) return "unknown";
    return error.errorNumber === -1743 ? "permission" : "prepare";
  } finally {
    if (draft && !attempted) {
      try { draft.close({ saving: "no" }); } catch {}
    }
    // Starting the logger can take longer than a Mail call. Flush only after the last measurement.
    if (timings.length) {
      try { console.log(timings.join("\\n")); } catch {}
    }
  }
}
`;
}

const errors = new Map([
  ["permission", "Allow Raycast to control Mail in System Settings > Privacy & Security > Automation."],
  ["account", "Enable the sender in Apple Mail or enter its exact address in extension preferences."],
  ["attachment", "Mail could not verify the attachment count. Check your Mail signature and screenshot."],
  ["envelope", "Check the sender and recipient in preferences and review Mail’s automatic Cc and Bcc settings."],
  ["prepare", "Mail could not prepare the message. Check the account and Mail drafts before trying again."],
]);

export async function sendMail(message: MailMessage, measure = false): Promise<void> {
  const error = validateAddresses(message.from, message.to);
  if (error) throw new MailError(error);
  if (/[\r\n\0]/.test(message.subject)) throw new MailError("Use a single line for the subject.");
  if (message.attachment !== undefined && (!isAbsolute(message.attachment) || !message.attachment.endsWith(".png"))) {
    throw new MailError("Select a new screenshot before sending.");
  }

  const input = measure ? { ...message, startedAt: Date.now() } : message;
  const status = await runAppleScript(mailScript(input), {
    language: "JavaScript",
    timeout: 45000,
    parseOutput({ stdout, stderr, error, exitCode, signal, timedOut }) {
      if (measure && stderr) {
        // Mail errors can contain private text. Never print raw subprocess output.
        const pattern =
          /^MUSE_TIME (startup|account|draft|recipient|fallback|attachment|verification|send) (\d{1,8})$/gm;
        for (const [, phase, ms] of stderr.matchAll(pattern))
          console.log(`Mail finished the ${phase} step in ${ms} ms.`);
      }
      return error || timedOut || exitCode !== 0 || signal ? "unknown" : stdout.trim();
    },
  }).catch(() => "unknown");
  if (status === "accepted") return;
  const reason = errors.get(status);
  throw reason ? new MailError(reason) : new DeliveryUnknown();
}
