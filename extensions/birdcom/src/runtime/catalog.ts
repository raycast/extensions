import { operations } from "../generated/catalog.gen";
import type { Route } from "./types";

export function route(name: string): Route {
  const found = operations.find((operation) => operation.name === name);
  if (!found) throw new Error(`The Bird operation ${name} is unavailable. Rebuild the extension.`);
  return found;
}

export const channels = [
  { id: "email", title: "Email", templates: "email.templates.list" },
  { id: "sms", title: "SMS", templates: "sms_templates.list" },
  { id: "whatsapp", title: "WhatsApp", templates: "whatsapp.templates.list" },
  { id: "amb", title: "Apple Messages", templates: "amb.templates.list" },
] as const;

export type Channel = (typeof channels)[number]["id"];

export function parseChannel(value: unknown): Channel | undefined {
  return channels.some((item) => item.id === value) ? (value as Channel) : undefined;
}

// Scope permissions come from the selected API operations, including reads
// needed for sender and template selectors.
export const scopes = [...new Set(operations.flatMap((operation) => operation.scopes))].sort();
