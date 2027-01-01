import { Message, VerificationLink } from "./types";
import { extractCode, extractVerificationLink } from "./utils";

export function sourceLabel({ source, account }: Pick<Message, "source" | "account">, multiple: boolean) {
  if (source !== "email") return "iMessage";
  return multiple && account ? account : "Email";
}

export function linkDomain(url: string) {
  return new URL(url).hostname.replace(/^www\./, "");
}

export function resultsFor(messages: Message[], showLinks: boolean, emailSearch = "") {
  const query = emailSearch.trim().toLowerCase();
  const codes: { message: Message; code: string; id: string }[] = [];
  const links: VerificationLink[] = [];
  const sorted = [...messages].sort((a, b) => Date.parse(b.message_date) - Date.parse(a.message_date));
  for (const message of sorted) {
    // iMessage search is already applied by useMessages. Email display text hides URLs.
    const matches =
      !query ||
      message.source === "imessage" ||
      [message.account, message.sender, message.displayText].some((value) => value?.toLowerCase().includes(query));
    const code = matches && extractCode(message.displayText);
    if (code) codes.push({ message, code, id: `${message.source}-${message.guid}` });
    if (!showLinks || links.length >= 10) continue;
    const link = extractVerificationLink(message.source === "imessage" ? message.displayText : message.text);
    if (link && (matches || linkDomain(link.url).includes(query)))
      links.push({
        ...link,
        messageId: message.guid,
        source: message.source || "email",
        messageDate: message.message_date,
        sender: message.sender,
        displayText: message.displayText,
        account: message.account,
      });
  }
  return { codes, links };
}

export function linkId(link: VerificationLink) {
  return `link-${link.source}-${link.messageId}`;
}

export function selectedResult({ codes, links }: ReturnType<typeof resultsFor>, selected?: string) {
  if (selected && (codes.some((c) => c.id === selected) || links.some((l) => linkId(l) === selected))) return selected;
  // Favor Paste when the same message contains both a link and a code.
  if (links.length && (!codes.length || Date.parse(links[0].messageDate) > Date.parse(codes[0].message.message_date))) {
    return linkId(links[0]);
  }
  return codes[0]?.id;
}
