import axios from "axios";
import load_preferences from "../utils/preferences";

export interface Contact {
  id: number;
  contact: string;
  reverse_alias_address?: string;
  reverse_alias: string;
  block_forward: boolean;
}

const { app_url, api_token } = load_preferences();
const client = axios.create({ baseURL: app_url, headers: { Authentication: api_token } });

export function address(contact: Contact) {
  return contact.reverse_alias_address || contact.reverse_alias.match(/<([^<>]+)>$/)?.[1] || contact.reverse_alias;
}

export async function listContacts(aliasId: number) {
  const contacts = new Map<number, Contact>();
  for (let page = 0; ; page++) {
    const { data } = await client.get<{ contacts: Contact[] }>(`/api/aliases/${aliasId}/contacts`, {
      params: { page_id: page },
    });
    const previous = contacts.size;
    for (const contact of data.contacts) contacts.set(contact.id, contact);
    if (data.contacts.length < 20 || contacts.size === previous) return Array.from(contacts.values());
  }
}

export async function createContact(aliasId: number, email: string) {
  const { data } = await client.post<Contact & { existed?: boolean }>(`/api/aliases/${aliasId}/contacts`, {
    contact: email,
  });
  return data;
}

export async function setContactBlocked(aliasId: number, id: number, blocked: boolean) {
  // SimpleLogin only offers a toggle. Check again after confirmation in case another client changed it.
  const current = (await listContacts(aliasId)).find((contact) => contact.id === id);
  if (!current || typeof current.block_forward !== "boolean") throw new Error("Refresh contacts and try again.");
  if (current.block_forward === blocked) return;
  const { data } = await client.post<{ block_forward: boolean }>(`/api/contacts/${id}/toggle`);
  if (data.block_forward !== blocked)
    throw new Error("Forwarding changed elsewhere. Check the contact's current state.");
}

export async function deleteContact(id: number) {
  await client.delete(`/api/contacts/${id}`);
}
