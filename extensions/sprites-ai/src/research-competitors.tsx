import { withAccessToken } from "@raycast/utils";
import { sprites } from "./sprites";
import { TaskForm } from "./task-form";

function ResearchCompetitors() {
  return (
    <TaskForm
      tool="research"
      heading="Sprites research"
      goalLabel="What should Sprites research?"
      goalPlaceholder="Which Meta ads are our top 3 competitors running right now, and what hooks do they use?"
    />
  );
}

export default withAccessToken(sprites)(ResearchCompetitors);
