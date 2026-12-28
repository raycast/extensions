import { getSelectedText } from "@raycast/api";
import { Link, LinkingError } from "../link";
import { readApplication } from "./automation";

interface Message {
  id: string;
  subject?: string;
  sender?: string;
  sent?: string | null;
}

export async function mailLinks(includeDetails = true): Promise<Link[]> {
  const messages = await readApplication<Message[]>(
    "com.apple.mail",
    `function optional(read) {
       try { return read() || ""; } catch (_) { return ""; }
     }
     return (app.selection() || []).map(message => {
       const id = message.messageId() || "";
       if (${!includeDetails}) return { id };
       return {
         id,
         subject: optional(() => message.subject()),
         sender: optional(() => message.sender()),
         sent: optional(() => message.dateSent())
       };
     });`,
  );
  if (!messages.length) throw new LinkingError("Select a message in Apple Mail first.");
  // A passage can only be attributed to a single message.
  const selection = includeDetails && messages.length === 1 ? (await getSelectedText().catch(() => "")).trim() : "";
  return messages.map(({ id, subject = "", sender = "", sent }) => {
    const messageId = id.trim().replace(/^<([^<>]+)>$/, "$1");
    if (!messageId || /[<>\s\p{Cc}]/u.test(messageId)) {
      throw new LinkingError("A selected message has no usable Message-ID. Select a delivered message.");
    }
    const messageSubject = subject.trim() || "No Subject";
    const date = sent ? new Date(sent) : undefined;
    return {
      kind: "mail",
      app: "Mail",
      title: selection || messageSubject,
      subject: messageSubject,
      selection,
      sender:
        sender
          .replace(/\s*<[^>]+>$/, "")
          .trim()
          .replace(/^"|"$/g, "") || sender,
      date: date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("sv-SE").format(date) : "",
      url: `message://%3C${encodeURIComponent(messageId).replaceAll("%40", "@")}%3E`,
    };
  });
}
