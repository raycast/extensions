import { Tool } from "@raycast/api";

import { loadChats, resolveChat } from "../ai/chats";
import { digitsOf, fold, loadContactCatalog } from "../ai/shared";
import { sendMessage } from "../helpers";

type Input = {
  /**
   * Who to send to: a contact name, group name, phone number, email address, or a chatGuid returned by get-chats.
   * Names are resolved by this tool. If the name is ambiguous, nothing is sent and the candidates are listed.
   */
  to: string;
  /** The text of the message. */
  text: string;
};

type Target = {
  name: string;
  detail: string;
  address: string;
  chatGuid?: string;
  service: "iMessage" | "SMS" | "auto";
};

async function resolveTarget(to: string): Promise<Target> {
  const value = to.trim();
  if (!value) throw new Error("A recipient is required.");

  const chats = await loadChats();
  const resolution = resolveChat(chats, value);
  if (resolution.kind === "match") {
    const chat = resolution.chat;
    let index = chat.guids.indexOf(value);
    if (index < 0 && chat.type === "direct") {
      const digits = digitsOf(value);
      index = chat.handles.findIndex(
        (handle) =>
          handle.toLowerCase() === value.toLowerCase() ||
          (digits.length >= 7 && digitsOf(handle).endsWith(digits.slice(-9))),
      );
    }
    if (index < 0 || chat.type === "group") index = 0;
    const guid = chat.guids[index];
    const service = guid.split(";")[0];
    return {
      name: chat.name,
      detail: chat.type === "group" ? `Group: ${chat.participants.join(", ")}` : chat.handles[index],
      address: chat.type === "group" ? chat.identifier : chat.handles[index],
      chatGuid: guid,
      service: service === "iMessage" || service === "SMS" ? service : "auto",
    };
  }
  if (resolution.kind === "ambiguous") {
    const list = resolution.candidates.map((chat) => `${chat.name} (${chat.guid})`).join("; ");
    throw new Error(`"${value}" matches several chats: ${list}. Ask the user which one, then use its chatGuid.`);
  }

  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (isEmail || digitsOf(value).length >= 7) {
    return { name: value, detail: value, address: value, service: isEmail ? "iMessage" : "auto" };
  }

  const terms = fold(value).split(/\s+/).filter(Boolean);
  const contacts = (await loadContactCatalog()).filter((contact) => {
    const text = fold([contact.displayName, contact.givenName, contact.familyName].join(" "));
    return terms.every((term) => text.includes(term));
  });
  if (contacts.length > 1) {
    const list = contacts
      .slice(0, 10)
      .map((contact) => contact.displayName)
      .join("; ");
    throw new Error(`"${value}" matches several contacts: ${list}. Ask the user which one.`);
  }
  const contact = contacts[0];
  const phone = contact?.phoneNumbers.find((p) => digitsOf(p.number).length >= 7)?.number;
  const address = phone ?? contact?.emailAddresses[0];
  if (!contact || !address) throw new Error(`No chat or contact with a phone number or email matched "${value}".`);
  return {
    name: contact.displayName,
    detail: address,
    address,
    service: phone ? "auto" : "iMessage",
  };
}

export default async function tool(input: Input) {
  const target = await resolveTarget(input.to);
  const result = await sendMessage({
    address: target.address,
    text: input.text,
    service_name: target.service,
    chat_guid: target.chatGuid,
  });
  if (result !== "Success") throw new Error(result.replace(/^Error:\s*/, ""));
  return `Message sent to ${target.name}`;
}

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const target = await resolveTarget(input.to);
  return {
    info: [
      { name: "To", value: target.name },
      { name: "Recipient", value: target.detail },
      { name: "Text", value: input.text },
    ],
  };
};
