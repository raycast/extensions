import { Tool } from "@raycast/api";
import { call } from "../lib";

type Input = {
  /** Source app name, e.g. "Slack". Omit for any app */
  appName?: string;
  /** Source app bundle id, e.g. com.tinyspeck.slackmacgap */
  bundleId?: string;
  /** Which links: any, site, pattern, contains or equals */
  kind: "any" | "site" | "pattern" | "contains" | "equals";
  /** Host for site, pattern for pattern, text for contains/equals */
  value?: string;
  /** Profile id from list-profiles; omit for the last used profile */
  profile?: string;
  /** How to open: tab, window or littleArdia (default tab) */
  open?: "tab" | "window" | "littleArdia";
  /** Group key from list-air-traffic-rules (only for tabs) */
  group?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: "Add this Air Traffic rule?",
  info: [
    { name: "From", value: input.appName ?? input.bundleId ?? "any app" },
    { name: "Links", value: `${input.kind}${input.value ? `: ${input.value}` : ""}` },
    { name: "Profile", value: input.profile ?? "last used" },
    { name: "Open", value: input.open ?? "tab" },
  ],
});

/** Add an Air Traffic Control rule routing links to a profile. */
export default async function tool(input: Input) {
  const when: Record<string, string> = { kind: input.kind };
  if (input.kind === "site") when.host = input.value ?? "";
  if (input.kind === "pattern") when.pattern = input.value ?? "";
  if (input.kind === "contains" || input.kind === "equals") when.text = input.value ?? "";
  return call("airTraffic.addRule", {
    from:
      input.appName || input.bundleId
        ? { name: input.appName ?? input.bundleId ?? "", ...(input.bundleId ? { bundleId: input.bundleId } : {}) }
        : null,
    when,
    profile: input.profile ?? null,
    open: input.open ?? "tab",
    group: input.group ?? null,
    enabled: true,
  });
}
