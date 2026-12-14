import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { hubLinks } from "./apps";
import { NeedsRepoError } from "./mcp";
import { SignInRequiredError } from "./oauth";

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "3 min ago", "yesterday", "in 2 days". */
export function relativeTime(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return undefined;
  const seconds = Math.round((then - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return "just now";
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 30) return rtf.format(Math.round(seconds / 86400), "day");
  if (abs < 86400 * 365) return rtf.format(Math.round(seconds / (86400 * 30)), "month");
  return rtf.format(Math.round(seconds / (86400 * 365)), "year");
}

export function fullDate(iso: string | null | undefined): string | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export const toDate = (iso: string | null | undefined) => {
  if (!iso) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/** `"Sam Lee" <sam@x.com>` reads as `Sam Lee`. */
export function personName(from: string | undefined): string | undefined {
  if (!from) return undefined;
  const named = from.match(/^\s*"?([^"<]+?)"?\s*</);
  return (named?.[1] ?? from).trim();
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * Keeps markdown from reading text as formatting, for titles and quotes shown in a detail pane.
 * Raycast reads \( and \[ as the start of a formula, so parentheses stay as they are and brackets become entities.
 */
export const escapeMarkdown = (s: string) =>
  s.replace(/[\\`*_{}[\]<>#+!|]/g, (c) => (c === "[" ? "&#91;" : c === "]" ? "&#93;" : `\\${c}`));

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/** A failure toast with Raycast's standard actions; a lost sign-in or a missing repo says so in its title. */
export async function showError(err: unknown, title = "Something went wrong"): Promise<void> {
  if (err instanceof NeedsRepoError) {
    await showFailureToast(err, {
      title: "Not on your Corsair account yet",
      primaryAction: { title: "Open Corsair", onAction: () => open(hubLinks.home) },
    });
    return;
  }
  await showFailureToast(err, { title: err instanceof SignInRequiredError ? "Signed out of Corsair" : title });
}
