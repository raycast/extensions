import type { LaunchProps } from "@raycast/api";
import { CaptureForm, type CaptureValues } from "./components/capture-form.tsx";

export default function AppendToScratchpad({
  launchContext,
  draftValues,
}: LaunchProps<{
  launchContext: { projectId?: string };
  draftValues: CaptureValues;
}>) {
  return (
    <CaptureForm
      mode="scratchpad"
      initialProjectId={launchContext?.projectId}
      draftValues={draftValues}
    />
  );
}
