import { withAccessToken } from "@raycast/utils";
import { sprites } from "./sprites";
import { TaskForm } from "./task-form";

function AnalyzeAds() {
  return (
    <TaskForm
      tool="analyze"
      heading="Sprites analysis"
      goalLabel="What should Sprites analyze?"
      goalPlaceholder="How did Google Ads perform in the last 30 days compared with the 30 before?"
    />
  );
}

export default withAccessToken(sprites)(AnalyzeAds);
