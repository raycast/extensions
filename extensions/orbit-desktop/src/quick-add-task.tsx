import type { LaunchProps } from "@raycast/api";
import { CaptureForm } from "./components/capture-form.tsx";

export default function QuickAddTask({
  launchContext,
}: LaunchProps<{ launchContext: { projectId?: string } }>) {
  return (
    <CaptureForm mode="task" initialProjectId={launchContext?.projectId} />
  );
}
