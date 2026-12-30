import { Form, ActionPanel, Action, showToast, Toast, PopToRootType, showHUD } from "@raycast/api";
import {
  addLeadingTimeToContentIfNecessary,
  appendContentToFile,
  getTodayJournalPath,
  showGraphPathInvalidToast,
  validateUserConfigGraphPath,
} from "./utils";

interface CommandForm {
  content: string;
}

export default function Command() {
  async function handleSubmit(values: CommandForm): Promise<boolean> {
    if (!values.content) {
      showToast({
        style: Toast.Style.Failure,
        title: "🐝 Type something to get started",
      });
      return false;
    }

    const content = addLeadingTimeToContentIfNecessary(values.content);

    try {
      await validateUserConfigGraphPath();
    } catch {
      showGraphPathInvalidToast();
      return false;
    }

    try {
      await showToast({ style: Toast.Style.Animated, title: "Adding notes" });
      await appendContentToFile(content, await getTodayJournalPath());
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Failed to save notes", message: String(error) });
      return false;
    }

    await showHUD("✅ Note added", { popToRootType: PopToRootType.Immediate });
    return true;
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add quick notes" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea id="content" title="Content" placeholder="Enter notes" />
    </Form>
  );
}
