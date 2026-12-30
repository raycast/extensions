import { execFile } from "node:child_process";
import { isAbsolute } from "node:path";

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
  if (!isAddress(to) || !/[@.]dotmail\.com$/i.test(to)) {
    return "Enter one Dot address at dotmail.com or a subdomain of dotmail.com.";
  }
}

// Only fixed status codes leave the script. Mail errors can include private message content.
const script = `
ObjC.import("Foundation");
function run() {
  const bytes = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
  const input = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(bytes, $.NSUTF8StringEncoding)));
  let draft;
  let attempted = false;
  try {
    const mail = Application("com.apple.mail");
    const enabled = mail.accounts().some(a => a.enabled() && a.emailAddresses().includes(input.from));
    if (!enabled) return "account";

    const outgoing = mail.OutgoingMessage({ visible: false, sender: input.from, subject: input.subject, content: input.body });
    mail.outgoingMessages.push(outgoing);
    draft = outgoing;
    draft.toRecipients.push(mail.ToRecipient({ address: input.to }));
    if (input.attachment) {
      draft.content.attachments.push(mail.Attachment({ fileName: Path(input.attachment) }));
    }

    if (draft.content.attachments.length !== (input.attachment ? 1 : 0)) return "attachment";
    if (mail.extractAddressFrom(draft.sender()) !== input.from ||
        draft.toRecipients.length !== 1 || draft.toRecipients[0].address() !== input.to ||
        draft.ccRecipients.length !== 0 || draft.bccRecipients.length !== 0) return "envelope";

    attempted = true;
    return draft.send() === true ? "accepted" : "unknown";
  } catch (error) {
    if (error.errorNumber === -1743) return "permission";
    return attempted ? "unknown" : "prepare";
  } finally {
    if (draft && !attempted) {
      try { draft.close({ saving: "no" }); } catch {}
    }
  }
}
`;

const errors = new Map([
  ["permission", "Allow Raycast to control Mail in System Settings > Privacy & Security > Automation."],
  ["account", "Enable the sender in Apple Mail or enter its exact address in extension preferences."],
  ["attachment", "Mail could not verify the attachment count. Check your Mail signature and screenshot."],
  ["envelope", "Check the sender and Dot address in preferences and review Mail’s automatic Cc and Bcc settings."],
  ["prepare", "Mail could not prepare the message. Check the account and Mail drafts before trying again."],
]);

export async function sendMail(message: MailMessage): Promise<void> {
  const error = validateAddresses(message.from, message.to);
  if (error) throw new MailError(error);
  if (/[\r\n\0]/.test(message.subject)) throw new MailError("Use a single line for the subject.");
  if (message.attachment !== undefined && (!isAbsolute(message.attachment) || !message.attachment.endsWith(".png"))) {
    throw new MailError("Select a new screenshot before sending.");
  }

  return new Promise((resolve, reject) => {
    const child = execFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", script],
      { timeout: 45000, killSignal: "SIGKILL" },
      (err, stdout) => {
        const status = err ? "unknown" : stdout.trim();
        if (status === "accepted") return resolve();
        const message = errors.get(status);
        reject(message ? new MailError(message) : new DeliveryUnknown());
      },
    );
    // If osascript exits early, the callback above handles the failure.
    child.stdin?.on("error", () => {});
    child.stdin?.end(JSON.stringify(message));
  });
}
