import { Detail, ActionPanel, Action, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { menuAction } from "./tracking";

export default function Command() {
  const start = async () => {
    try {
      await menuAction("start");
      await showToast(Toast.Style.Success, "Clocked in");
    } catch (error) {
      await showFailureToast(error, { title: "Could not clock in" });
    }
  };

  return (
    <Detail
      markdown={`# Clock In

Start a new work session.`}
      actions={
        <ActionPanel>
          <Action title="Start Session" onAction={start} />
        </ActionPanel>
      }
    />
  );
}
