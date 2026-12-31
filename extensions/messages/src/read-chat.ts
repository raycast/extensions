import { loadChats, resolveChat } from "./ai/chats";
import { getMessages } from "./ai/messages";
import { timeHeader } from "./ai/shared";

type Input = {
  /** The `uri` of an item a mention search returned. */
  uri: string;
};

export default async function readChat(input: Input): Promise<string> {
  const guid = decodeURIComponent(input.uri.replace("messages://chat/", ""));
  const chats = await loadChats();
  const resolution = resolveChat(chats, guid);
  if (resolution.kind !== "match") return `Chat ${guid} was not found.`;

  const chat = resolution.chat;
  const { messages } = await getMessages({ chats: [chat], limit: 50 }, chats);
  const { now, timeZone } = timeHeader();

  const lines = messages.map((message) => {
    const parts = [message.event ? `_${message.event}_` : undefined, message.text];
    if (message.replyTo) parts.unshift(`(reply to ${message.replyTo.sender}: "${message.replyTo.text}")`);
    if (message.attachments) parts.push(message.attachments.map((a) => `[${a.kind}: ${a.name}]`).join(" "));
    if (message.reactions) parts.push(`(${message.reactions.join(", ")})`);
    return `- ${message.date} **${message.sender}**: ${parts.filter(Boolean).join(" ")}`;
  });

  return [
    `# ${chat.name}`,
    `chatGuid: ${chat.guid}`,
    `type: ${chat.type}${chat.type === "group" ? `, participants: ${chat.participants.join(", ")}` : ""}`,
    `now: ${now} (${timeZone})`,
    "",
    "Latest messages, oldest first:",
    ...lines,
  ].join("\n");
}
