import { withAccessToken } from "@raycast/utils";
import { sprites } from "./sprites";
import { TaskForm } from "./task-form";

function AskSprites() {
  return (
    <TaskForm
      tool="run_task"
      heading="Sprites task"
      goalLabel="What should Sprites do?"
      goalPlaceholder="Pause Google Ads keywords that spent over $50 last week with no conversions"
      showIntent
    />
  );
}

export default withAccessToken(sprites)(AskSprites);
