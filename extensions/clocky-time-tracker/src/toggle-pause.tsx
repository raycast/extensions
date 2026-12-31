import { Detail, ActionPanel, Action, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { toggleActivePause } from "./tracking";

export default function Command() {
  const toggle = async () => {
    try {
      const message = await toggleActivePause();
      await showToast(Toast.Style.Success, message);
    } catch (error) {
      await showFailureToast(error, { title: "Could not change pause" });
    }
  };

  return (
    <Detail
      markdown={`# Pause / Resume

Toggle pause for the active session.`}
      actions={
        <ActionPanel>
          <Action title="Toggle Pause" onAction={toggle} />
        </ActionPanel>
      }
    />
  );
}
