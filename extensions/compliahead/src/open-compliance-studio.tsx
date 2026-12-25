import { ALLOWED_STUDIO_TABS, openStudioTarget } from "./lib/studio-url";

export default async function Command() {
  const tab = ALLOWED_STUDIO_TABS.has("readiness") ? "readiness" : "covenant";
  await openStudioTarget(
    `?tab=${encodeURIComponent(tab)}`,
    "CompliAhead Studio",
  );
}
