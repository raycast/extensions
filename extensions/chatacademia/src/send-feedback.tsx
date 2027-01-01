import { Action, ActionPanel, Form, Icon, Toast, popToRoot, showToast } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { useState } from "react";
import { submitFeedback } from "./lib/api";
import { authorize, oauthClient } from "./lib/auth";
import { showError } from "./lib/feedback";

type FeedbackType = "bug" | "feature" | "improvement" | "question" | "other";

function SendFeedback() {
  const [error, setError] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Send Feedback"
            icon={Icon.Envelope}
            onSubmit={async ({ type, message }: { type: FeedbackType; message: string }) => {
              if (!message.trim()) return setError("Required");
              setIsLoading(true);
              try {
                await submitFeedback(type, `${message.trim()}\n\n(Sent from the ChatAcademia Raycast extension)`);
                await showToast({ style: Toast.Style.Success, title: "Thanks! Feedback sent" });
                await popToRoot();
              } catch (failure) {
                await showError(failure, "Could not send feedback");
              } finally {
                setIsLoading(false);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Send a message to the ChatAcademia team from your signed-in account." />
      <Form.Dropdown id="type" title="Type" defaultValue="improvement">
        <Form.Dropdown.Item value="bug" title="Bug" icon={Icon.Bug} />
        <Form.Dropdown.Item value="feature" title="Feature Request" icon={Icon.Stars} />
        <Form.Dropdown.Item value="improvement" title="Improvement" icon={Icon.ArrowUpCircle} />
        <Form.Dropdown.Item value="question" title="Question" icon={Icon.QuestionMarkCircle} />
        <Form.Dropdown.Item value="other" title="Other" icon={Icon.Ellipsis} />
      </Form.Dropdown>
      <Form.TextArea
        id="message"
        title="Message"
        placeholder="What should we know?"
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

export default withAccessToken({ authorize, client: oauthClient })(SendFeedback);
