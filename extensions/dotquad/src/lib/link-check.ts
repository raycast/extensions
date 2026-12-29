import type { LinkCheck } from "./types";

const ORDER = ["danger", "warning", "info", "good"];

/** Most serious first. */
export const sortSignals = (signals: LinkCheck["signals"]) =>
  [...signals].sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level));

/** It never says "safe": a new scam can look clean. Otherwise the worst sign says why. */
export function linkVerdict({ verdict, signals }: LinkCheck): { title: string; detail: string } {
  if (verdict === "no_warning_signs")
    return {
      title: "No warning signs",
      detail: "That isn't a guarantee. If you didn't expect the link, ask the person who sent it.",
    };
  const worst = sortSignals(signals).find((s) => s.level === "danger" || s.level === "warning");
  return {
    title: verdict === "caution" ? "Be careful" : "Warning signs",
    detail: worst
      ? `${worst.title}. ${worst.detail}`
      : "Don't open it unless you know who sent it.",
  };
}

/** "Goes to", or that nothing answered there. */
export const destinationLabel = ({ final }: LinkCheck) =>
  final.status === null ? "Nothing answered at" : "Goes to";

export function linkText(check: LinkCheck): string {
  return [
    `${linkVerdict(check).title}: ${check.url}`,
    `${destinationLabel(check)}: ${check.final.url}`,
    ...sortSignals(check.signals).map((s) => `- ${s.title}. ${s.detail}`),
  ].join("\n");
}

/** Markdown that shows an address as text. Raycast would otherwise make it a link to click. */
export const addressBlock = (url: string) =>
  `\`\`\`\n${url.replace(/[`\s]/g, encodeURIComponent)}\n\`\`\``;
