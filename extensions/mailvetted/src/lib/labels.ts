import { Color, Icon, type Image } from "@raycast/api";
import type { State } from "./client";

export const STATES: Record<State, { label: string; color: Color; icon: Image.ImageLike; hint: string }> = {
  deliverable: {
    label: "Deliverable",
    color: Color.Green,
    icon: { source: Icon.CheckCircle, tintColor: Color.Green },
    hint: "The mailbox exists and accepts mail.",
  },
  risky: {
    label: "Risky",
    color: Color.Orange,
    icon: { source: Icon.Warning, tintColor: Color.Orange },
    hint: "The address may work, but the mailbox could not be confirmed (catch-all, full mailbox and similar).",
  },
  undeliverable: {
    label: "Undeliverable",
    color: Color.Red,
    icon: { source: Icon.XMarkCircle, tintColor: Color.Red },
    hint: "Mail to this address will not arrive, or the address should not be mailed.",
  },
  unknown: {
    label: "Unknown",
    color: Color.SecondaryText,
    icon: { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText },
    hint: "The mail server did not give a definite answer. Unknown results are free; try again later.",
  },
};

export function stateOf(value: string | undefined): State {
  return value === "deliverable" || value === "undeliverable" || value === "risky" ? value : "unknown";
}

/** Reason codes from https://mailvetted.com/docs/api#fields, in plain words. */
const REASONS: Record<string, string> = {
  mailbox_ok: "The mailbox exists and accepts mail.",
  catch_all_verified: "The domain accepts every address; this address was confirmed by sending history.",
  provider_history_ok: "The provider accepts every address; this address was confirmed by real sending history.",
  catch_all_provider_ok: "The domain looks catch-all; the real mail server confirmed the mailbox.",
  rule_allow: "Marked valid by an allow rule on your account.",
  mailbox_not_found: "The mailbox does not exist.",
  mailbox_disabled: "The mailbox has been disabled.",
  catch_all_provider_rejected: "The domain looks catch-all, but the real mail server says the mailbox does not exist.",
  provider_temp_reject: "The provider answered exactly as it does for addresses that do not exist.",
  bad_syntax: "The address format is invalid.",
  typo_domain: "The domain has a typo.",
  domain_not_found: "The domain does not exist.",
  no_mx: "The domain does not accept email (no MX record).",
  null_mx: "The domain explicitly refuses email (null MX).",
  disposable: "Disposable (temporary) email service.",
  previous_hard_bounce: "Earlier mail to this address hard-bounced.",
  known_trap: "Known spam trap.",
  complaint_fbl: "The recipient has filed a spam complaint before.",
  unsubscribed: "The recipient has unsubscribed.",
  abandoned_mailbox: "Abandoned mailbox that has been full for a long time.",
  role_based: "Role address (like info@ or sales@): it reaches a department, not a person.",
  rule_block: "Blocked by a rule on your account.",
  catch_all_domain: "The domain accepts every address; the mailbox could not be confirmed.",
  mailbox_uncertain: "The mail server did not clearly confirm the mailbox.",
  mailbox_full: "The mailbox is full.",
  provider_accepts_all: "The provider accepts every address; it cannot be verified from outside.",
  greylisted: "The server temporarily asked to try again later.",
  smtp_timeout: "The mail server did not respond in time.",
  smtp_temp_error: "The mail server returned a temporary error.",
  ip_blocked: "The mail server temporarily blocked the verification server.",
  dns_timeout: "The domain's DNS server did not respond.",
  smtp_unexpected: "Unexpected response from the mail server.",
  verification_refused: "The receiving server does not allow verification (usually a security gateway).",
  no_ip_available: "Verification capacity is busy right now; try again shortly.",
  timeout: "No result within the maximum wait. Nothing was charged; try again.",
};

export function reasonText(code: string | undefined): string {
  if (!code) return "No reason given.";
  return REASONS[code] ?? code.replace(/_/g, " ");
}

export function yesNo(value: boolean | null | undefined): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "Not reported";
}
