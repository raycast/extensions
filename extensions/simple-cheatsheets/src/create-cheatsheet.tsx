import { PopToRootType, closeMainWindow, showHUD } from "@raycast/api";
import { CheatsheetForm } from "./components/CheatsheetForm";
import { showFailure } from "./components/notifications";

export default function CreateCheatsheet() {
  return (
    <CheatsheetForm
      mode="create"
      isRoot
      onSaved={async (outcome) => {
        try {
          await showHUD(`Saved “${outcome.record.title}”`, { popToRootType: PopToRootType.Immediate });
        } catch (error) {
          await showFailure("Saved, but could not show confirmation", error);
          await closeMainWindow({ popToRootType: PopToRootType.Immediate });
        }
      }}
    />
  );
}
