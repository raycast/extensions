// Linked-device text for the settings page. No Raycast imports, so it can be tested.
import type { LinkedDevice } from "../signal/service.ts";
import { day } from "./text.ts";

export function devicesMarkdown(devices: LinkedDevice[] | undefined): string {
  if (!devices) return "# Linked devices\n\nLoading…";
  const rows = devices.map(
    (d) =>
      `| ${d.id === 1 ? "📱" : "💻"} ${d.name ?? "(no name)"}${d.isThisDevice ? " **(this Mac)**" : ""} | ${day(d.createdAt)} | ${day(d.lastSeenAt)} |`,
  );
  return (
    "# Linked devices\n\n| Device | Linked | Last seen |\n| --- | --- | --- |\n" +
    rows.join("\n") +
    "\n\nSignal allows up to 5 linked devices. Remove old ones on your phone under Settings → Linked devices."
  );
}
