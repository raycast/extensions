import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import type { CommandMode, CommandTurn } from "../lib/command";
import { MAX_COMMAND_INPUT } from "../lib/wire";
import { isoToDate, todayISO } from "../lib/format";
import { AskPreview } from "./ask-preview";

/** The modes that a user can type in. A breakdown starts from an Agenda row. */
export type AskFormMode = Exclude<CommandMode, "breakdown">;

interface AskFormValues {
  text: string;
  mode: string;
  date: Date | null;
}

/**
 * The form of Ask Reassign. Submit pushes the preview; no change saves before Apply.
 * `date` is the day that the turn before sent. A follow-up with no day keeps the Day field empty.
 * `backSteps` goes to the preview, so its Done can go back to Agenda.
 */
export function AskForm(props: {
  text?: string;
  mode?: AskFormMode;
  date?: string;
  history?: CommandTurn[];
  onChanged?: () => void;
  backSteps?: number;
  // Only a pushed form sets a title. At the root of Ask Reassign, Raycast shows the command title.
  navigationTitle?: string;
}) {
  const { push } = useNavigation();
  const history = props.history ?? [];
  const followUp = history.length > 0;

  async function submit(values: AskFormValues) {
    const input = values.text.trim();
    if (!input) {
      await showToast({ style: Toast.Style.Failure, title: "Type a request first" });
      return;
    }
    if (input.length > MAX_COMMAND_INPUT) {
      await showToast({
        style: Toast.Style.Failure,
        title: "The request is too long",
        message: `Use ${MAX_COMMAND_INPUT.toLocaleString("en-US")} characters or less.`,
      });
      return;
    }
    const mode: AskFormMode = values.mode === "braindump" ? "braindump" : "line";
    // An empty day sends no date, so the server uses today in the account timezone.
    const day = values.date ? todayISO(values.date) : undefined;
    push(
      <AskPreview
        request={{ input, mode, ...(day ? { date: day } : {}), ...(followUp ? { history } : {}) }}
        history={followUp ? history : undefined}
        onChanged={props.onChanged}
        backSteps={props.backSteps}
        navigationTitle="Ask Reassign"
      />,
    );
  }

  return (
    <Form
      navigationTitle={props.navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Preview Changes" icon={Icon.Stars} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Ask"
        placeholder="Move gym to Friday, and add 2 hours of deep work tomorrow morning"
        defaultValue={props.text ?? ""}
        autoFocus
      />
      <Form.Dropdown
        id="mode"
        title="Mode"
        defaultValue={props.mode ?? "line"}
        info="One request: one change or a few related changes. Brain dump: a long list of tasks and ideas that Reassign sorts into your plan."
      >
        <Form.Dropdown.Item value="line" title="One request" />
        <Form.Dropdown.Item value="braindump" title="Brain dump" />
      </Form.Dropdown>
      <Form.DatePicker
        id="date"
        title="Day"
        type={Form.DatePicker.Type.Date}
        defaultValue={props.date ? isoToDate(props.date) : null}
        info="The day that “today” and “tomorrow” refer to. Leave it empty for today in Reassign."
      />
      {followUp && <Form.Description text="Reassign reads your earlier requests in this chat." />}
    </Form>
  );
}
