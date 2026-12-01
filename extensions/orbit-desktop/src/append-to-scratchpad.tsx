import type { LaunchProps } from "@raycast/api";
import { CaptureForm } from "./components/capture-form.tsx";

export default function AppendToScratchpad({
  launchContext,
}: LaunchProps<{ launchContext: { projectId?: string } }>) {
  return (
    <CaptureForm
      mode="scratchpad"
      initialProjectId={launchContext?.projectId}
    />
  );
}
