import { open, showHUD } from "@raycast/api";
import { prefs } from "./api/tscli";

/** COMPARISON #6 — Admin Console (✅ no tscli needed; URL preference kept for self-hosted admins). */
export default async function AdminConsoleCommand() {
  const url = prefs().adminConsoleURL?.trim() || "https://login.tailscale.com/admin/machines";
  await open(url);
  await showHUD("Opened Admin Console");
}
