import { openStudioTarget } from "./lib/studio-url";

export default async function Command() {
  await openStudioTarget("os-layer", "CompliAhead OS-Layer");
}
