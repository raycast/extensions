import type { gmail_v1 } from "@googleapis/gmail";
import { Message } from "./types";
import { extractCode, stripHtmlTags, extractVerificationLink } from "./utils";

/**
 * Find the most appropriate body parts from the payload.
 * Returns both HTML and plain text parts if found.
 */
function findBodyParts(part: gmail_v1.Schema$MessagePart): {
  htmlPart: gmail_v1.Schema$MessagePart | null;
  plainPart: gmail_v1.Schema$MessagePart | null;
} {
  const result = {
    htmlPart: part.mimeType === "text/html" ? part : null,
    plainPart: part.mimeType === "text/plain" ? part : null,
  };

  if (part.parts) {
    for (const subPart of part.parts) {
      // If we've already found both, no need to search deeper in this branch
      if (result.htmlPart && result.plainPart) break;

      if (!result.htmlPart && subPart.mimeType === "text/html") {
        result.htmlPart = subPart;
      }
      if (!result.plainPart && subPart.mimeType === "text/plain") {
        result.plainPart = subPart;
      }

      // Recursively search if we haven't found both types yet
      if ((!result.htmlPart || !result.plainPart) && subPart.parts) {
        const nestedResult = findBodyParts(subPart);
        if (!result.htmlPart && nestedResult.htmlPart) {
          result.htmlPart = nestedResult.htmlPart;
        }
        if (!result.plainPart && nestedResult.plainPart) {
          result.plainPart = nestedResult.plainPart;
        }
      }
    }
  }
  return result;
}

/**
 * Decode email body based on encoding.
 * Handles base64 and quoted-printable (basic common cases).
 */
function decodeBody(bodyPart: gmail_v1.Schema$MessagePart | null): string {
  if (!bodyPart?.body?.data) {
    return "";
  }

  let bodyData = bodyPart.body.data;
  const encoding = bodyPart.headers
    ?.find((h) => h.name?.toLowerCase() === "content-transfer-encoding")
    ?.value?.toLowerCase();

  // Decode Base64
  // Gmail API uses URL-safe Base64, need to convert hyphens and underscores
  bodyData = bodyData.replace(/-/g, "+").replace(/_/g, "/");
  let decodedBody = Buffer.from(bodyData, "base64").toString("utf-8");

  // Decode Quoted-Printable (basic handling)
  if (encoding === "quoted-printable") {
    // Replace soft line breaks (= followed by newline)
    decodedBody = decodedBody.replace(/=\r?\n/g, "");
    // Replace encoded characters (=XX)
    decodedBody = decodedBody.replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => {
      try {
        return String.fromCharCode(parseInt(hex, 16));
      } catch (e) {
        return `=${hex}`; // Keep original if parsing fails
      }
    });
  }

  return decodedBody;
}

/**
 * Decodes quoted-printable sequences in URLs
 * This is especially important for Apple Mail which can break URLs with quoted-printable encoding
 *
 * @param url - URL that might contain quoted-printable sequences
 * @returns Properly decoded URL
 */
function decodeQuotedPrintableUrl(url: string): string {
  if (!url) return url;

  // Replace =XX sequences with their actual characters
  // This regex matches an equals sign followed by two hex digits
  return url.replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => {
    try {
      return String.fromCharCode(parseInt(hex, 16));
    } catch (e) {
      return `=${hex}`; // Keep original if parsing fails
    }
  });
}

/**
 * Process email content into a standardized Message object.
 * This function encapsulates the Gmail processing logic for email content.
 *
 * @param guid - Unique identifier for the message
 * @param subject - Email subject
 * @param from - Sender information
 * @param date - Message date as Date object
 * @param htmlBody - HTML content of the email, if available
 * @param plainBody - Plain text content of the email, if available
 * @param snippet - Optional fallback snippet if both body parts are missing
 * @param lookbackMinutes - Optional time window for filtering
 * @returns A processed Message object with text for link detection and displayText for UI/code detection
 */
export function processGmailContent(
  guid: string,
  subject: string,
  from: string,
  date: Date,
  htmlBody: string | null,
  plainBody: string | null,
  snippet = "",
  lookbackMinutes = 0
): Message | null {
  // Double-check message is within our time window
  const msgTime = date.getTime();

  // Only apply time window filtering if lookbackMinutes is provided
  if (lookbackMinutes > 0) {
    // Ensure message isn't older than our lookback window
    const maxAge = lookbackMinutes * 60 * 1000;
    if (Date.now() - msgTime > maxAge) {
      return null;
    }
  }

  // Determine text for link detection (prefer raw HTML)
  const textForLinkDetection = htmlBody || plainBody || snippet;

  // Determine text for display and code detection (prefer plain text)
  let textForDisplay = "";
  if (plainBody) {
    textForDisplay = plainBody;
  } else if (htmlBody) {
    textForDisplay = stripHtmlTags(htmlBody); // Clean HTML if no plain text
  } else {
    textForDisplay = snippet || ""; // Fallback to snippet
  }

  // Create the initial message object
  const msgObject: Message = {
    guid,
    message_date: date.toISOString(),
    sender: from,
    // Use raw text (subject + best available body) for link detection
    text: `${subject}\n${textForLinkDetection || ""}`,
    // Use display text (subject + preferred plain/cleaned body) for code detection and UI
    displayText: `${subject}\n${textForDisplay || ""}`,
    source: "email" as const,
  };

  // Check if a link was detected in the raw text
  const linkInfo = extractVerificationLink(msgObject.text);
  if (linkInfo) {
    // Fix quoted-printable encoding issues in the URL (particularly for Apple Mail)
    if (linkInfo.url) {
      linkInfo.url = decodeQuotedPrintableUrl(linkInfo.url);
    }

    // If a link *type* was determined, replace all URLs in the display text with a placeholder
    const placeholder = `[${linkInfo.type === "sign-in" ? "Sign In" : "Verification"} Link]`;
    // Use a regex to replace *all* occurrences of likely URLs in the display text
    const urlRegex = /https?:\/\/[-A-Za-z0-9+&@#/%?=~_|!:,.;]*[-A-Za-z0-9+&@#%=~_|]/gi;
    msgObject.displayText = msgObject.displayText.replace(urlRegex, placeholder);
  }

  return msgObject;
}

function messageFromGmail(msg: gmail_v1.Schema$Message, guid: string, email: string, lookback: number) {
  const header = (name: string) => msg.payload?.headers?.find((h) => h.name?.toLowerCase() === name)?.value || "";
  const parts = findBodyParts(msg.payload || {});
  const date = new Date(Number(msg.internalDate || 0));
  if (Number.isNaN(date.getTime())) return null;
  const message = processGmailContent(
    guid,
    header("subject"),
    header("from"),
    date,
    parts.htmlPart && decodeBody(parts.htmlPart),
    parts.plainPart && decodeBody(parts.plainPart),
    msg.snippet || "",
    lookback
  );
  return message && { ...message, account: email };
}

export function gmailError(error: unknown) {
  type ApiError = { status?: number; data?: { error?: { errors?: { reason?: string }[] } } };
  const response = (error as { response?: ApiError })?.response;
  return { status: response?.status, reason: response?.data?.error?.errors?.[0]?.reason };
}

// Gmail reports quota and account restrictions as 403s too.
const inboxRestrictions = new Set([
  "accessNotConfigured",
  "domainPolicy",
  "insufficientPermissions",
  "dailyLimitExceeded",
  "quotaExceeded",
  "rateLimitExceeded",
  "userRateLimitExceeded",
]);

// The cache belongs to one inbox and one open command. A null entry means this
// message had no match or was forbidden. Transient errors are retried.
export class InboxCache {
  private entries = new Map<string, Message | null>();

  results(since: number) {
    const matches: Message[] = [];
    for (const [id, message] of this.entries) {
      if (!message) continue;
      if (Date.parse(message.message_date) < since) this.entries.set(id, null);
      else matches.push(message);
    }
    return matches;
  }

  async read(
    api: gmail_v1.Gmail,
    account: { id: string; email: string },
    options: { minutes: number; unread: boolean; links: boolean },
    publish: () => void,
    signal: AbortSignal
  ) {
    // Recheck IDs across the rolling window so late delivery and read-state
    // changes are visible even when a newer message arrived in another inbox.
    const since = Date.now() - options.minutes * 60000;
    const { data } = await api.users.messages.list(
      {
        userId: "me",
        q: `after:${Math.floor(since / 1000)}${options.unread ? " is:unread" : ""}`,
        maxResults: 50,
        fields: "messages/id",
      },
      { signal }
    );
    if (signal.aborted) return;
    const ids = new Set((data.messages ?? []).flatMap((m) => (m.id ? [m.id] : [])));
    for (const id of this.entries.keys()) {
      if (!ids.has(id)) this.entries.delete(id);
    }
    publish();
    const pending = [...ids].filter((id) => !this.entries.has(id));
    let failure: unknown;
    for (let i = 0; i < pending.length && !signal.aborted; i += 3) {
      const batch = await Promise.allSettled(
        pending.slice(i, i + 3).map(async (id) => {
          const response = await api.users.messages.get({ userId: "me", id, format: "full" }, { signal });
          if (signal.aborted) return;
          const msg = messageFromGmail(response.data, `${account.id}:${id}`, account.email, options.minutes);
          const match = msg && (extractCode(msg.displayText) || (options.links && extractVerificationLink(msg.text)));
          this.entries.set(id, match ? msg : null);
          if (match) publish();
        })
      );
      for (const [offset, result] of batch.entries()) {
        if (result.status !== "rejected") continue;
        const { status, reason } = gmailError(result.reason);
        if (status === 404) continue; // Deleted between listing and reading.
        if (status === 403 && (!reason || !inboxRestrictions.has(reason))) {
          // Only remember an explicit denial. Retry ambiguous failures on a later poll.
          if (reason === "forbidden") this.entries.set(pending[i + offset], null);
          continue;
        }
        if (status === 401 || status === 403 || status === 429) throw result.reason;
        failure = result.reason;
      }
    }
    if (failure) throw failure;
  }
}
