import { toggleBooleanSetting } from "./lib/toggle-setting";

export default async function ToggleDNS() {
  await toggleBooleanSetting({ name: "accept-dns", label: "Tailscale DNS" });
}
