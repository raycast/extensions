import type { InboxFullMessage } from "shipmail";
import { getDomain } from "tldts";

import { senderLabel, senderOf, verificationCodeOf, type MailboxRef } from "./mail";

export type LoginCode = {
  readonly messageId: string;
  readonly code: string;
  readonly sender: string;
  readonly senderAddress: string | null;
  readonly senderHost: string | null;
  readonly senderSite: string | null;
  readonly mailboxEmail: string;
  readonly receivedAt: string;
};

export type TabSite = { readonly host: string; readonly site: string };

export function siteOf(host: string): string {
  const normalized = host.toLowerCase().replace(/\.$/, "");
  return getDomain(normalized, { allowPrivateDomains: true }) ?? normalized;
}

export function loginCodeOf(
  message: Pick<InboxFullMessage, "id" | "from" | "received_at">,
  mailbox: MailboxRef,
): LoginCode | null {
  const code = verificationCodeOf(message);
  const sender = senderOf(message);
  const address = sender.email?.toLowerCase() ?? null;
  if (!code || address === mailbox.email.toLowerCase()) return null;
  const host = address?.split("@")[1] ?? null;
  return {
    messageId: message.id,
    code,
    sender: senderLabel(sender.name, sender.email),
    senderAddress: address,
    senderHost: host,
    senderSite: host ? siteOf(host) : null,
    mailboxEmail: mailbox.email,
    receivedAt: message.received_at,
  };
}

export function tabSiteOf(url: string): TabSite | null {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
  return host ? { host, site: siteOf(host) } : null;
}

export function focusedTabUrl(
  tabs: readonly { readonly url: string; readonly title?: string | undefined; readonly active: boolean }[],
  focusedTitle: string | null,
): string | null {
  const active = tabs.filter((tab) => tab.active);
  if (active.length === 1) return active[0]?.url ?? null;
  if (focusedTitle === null) return null;
  const titled = active.filter((tab) => tab.title?.trim() === focusedTitle.trim());
  return titled.length === 1 ? (titled[0]?.url ?? null) : null;
}

export type LoginCodeChoice =
  { readonly kind: "none" } | { readonly kind: "one"; readonly code: LoginCode } | { readonly kind: "several" };

function senderKey(code: LoginCode): string {
  return code.senderAddress ?? code.sender;
}

function fromOneSender(codes: readonly LoginCode[]): LoginCodeChoice | null {
  const newest = codes[0];
  if (!newest) return null;
  const senders = new Set(codes.map(senderKey));
  return senders.size === 1 ? { kind: "one", code: newest } : { kind: "several" };
}

export function chooseLoginCode(codes: readonly LoginCode[], tab: TabSite | null): LoginCodeChoice {
  if (codes.length === 0) return { kind: "none" };
  if (tab) {
    const sameHost = fromOneSender(codes.filter((code) => code.senderHost === tab.host));
    if (sameHost) return sameHost;
    const sameSite = fromOneSender(codes.filter((code) => code.senderSite === tab.site));
    if (sameSite) return sameSite;
  }
  return fromOneSender(codes) ?? { kind: "none" };
}
