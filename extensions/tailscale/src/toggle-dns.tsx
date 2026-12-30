import { toggleBooleanSetting } from "./lib/toggle-setting";

export default async function ToggleDNS() {
  await toggleBooleanSetting({
    name: "accept-dns",
    readingTitle: "Reading Tailscale DNS setting",
    enablingTitle: "Enabling Tailscale DNS",
    disablingTitle: "Disabling Tailscale DNS",
    enabledTitle: "Tailscale DNS enabled",
    disabledTitle: "Tailscale DNS disabled",
    failureTitle: "Failed to toggle Tailscale DNS",
  });
}
