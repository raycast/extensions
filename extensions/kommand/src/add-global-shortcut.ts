import { openEditor } from "./lib/launch";

export default async function addGlobalShortcut() {
  await openEditor({ kind: "global" });
}
