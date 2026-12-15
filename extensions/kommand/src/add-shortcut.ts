import { getFrontmostApplication } from "@raycast/api";
import { openEditor } from "./lib/launch";

export default async function addShortcut() {
  // Resolve before any launch or HUD can change the active application.
  const app = await getFrontmostApplication().catch(() => undefined);
  await openEditor({ kind: "app", bundleId: app?.bundleId });
}
