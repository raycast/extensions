import { Action, ActionPanel, Form, Icon, LaunchProps, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { SessionDetail } from "./components/session";
import { startTask, TaskAccess, TaskEffort, TaskPlan, validateTaskPrompt } from "./lib/agent";
import { openCommand } from "./lib/ui";
import { errorMessage } from "./lib/yab";

/** Stands for "let Yab decide" in the dropdowns, which can't hold an empty value. */
const DEFAULT = "default";

interface TaskFormValues {
  prompt: string;
  access: string;
  plan: string;
  model: string;
  effort: string;
  noPerson: boolean;
}

export default function Command(props: LaunchProps<{ launchContext: { prompt?: string } }>) {
  const { push } = useNavigation();
  const [isStarting, setIsStarting] = useState(false);
  const starting = useRef(false);
  // A link can open this command with a task already written.
  const linkedPrompt = typeof props.launchContext?.prompt === "string" ? props.launchContext.prompt : "";

  // Only the task itself goes through the form's state. The other fields keep their last values
  // between runs with `storeValue`, which a field tied to that state can't do.
  const { handleSubmit, itemProps } = useForm<TaskFormValues>({
    initialValues: { prompt: linkedPrompt },
    onSubmit: submit,
    validation: { prompt: (value) => validateTaskPrompt(value ?? "") },
  });

  async function submit(values: TaskFormValues) {
    // Yab takes a moment to report a task; a second submit meanwhile would start, and bill, another.
    if (starting.current) return;
    starting.current = true;
    setIsStarting(true);
    const access: TaskAccess = values.access === "full" ? "full" : "browser";
    const toast = await showToast({ style: Toast.Style.Animated, title: "Starting Task…" });
    try {
      const sessionId = await startTask({
        prompt: values.prompt,
        access,
        plan: values.plan === DEFAULT ? undefined : (values.plan as TaskPlan),
        model: values.model,
        effort: values.effort === DEFAULT ? undefined : (values.effort as TaskEffort),
        noPerson: values.noPerson,
      });
      toast.style = Toast.Style.Success;
      toast.title = "Task Started";
      push(<SessionDetail sessionId={sessionId} />);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't Start the Task";
      toast.message = errorMessage(error);
    } finally {
      starting.current = false;
      setIsStarting(false);
    }
  }

  return (
    <Form
      isLoading={isStarting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Task" icon={Icon.Play} onSubmit={handleSubmit} />
          <Action
            title="Show Agent Sessions"
            icon={Icon.BulletPoints}
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            onAction={() => openCommand("sessions")}
          />
        </ActionPanel>
      }
    >
      {linkedPrompt ? <Form.Description text="A link filled in this task. Read all of it before you run it." /> : null}
      <Form.TextArea
        title="Task"
        placeholder="Find the unread message from Alex in Slack and summarize it"
        {...itemProps.prompt}
      />
      <Form.Dropdown
        id="access"
        title="Access"
        storeValue
        info="Browser is enough for website work. Browser and Mac also lets the agent read files and run commands on this Mac; Yab may ask you to approve that."
      >
        <Form.Dropdown.Item value="browser" title="Browser" icon={Icon.Globe} />
        <Form.Dropdown.Item value="full" title="Browser and Mac" icon={Icon.Terminal} />
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown id="plan" title="AI Plan" storeValue info="The plan that pays for and runs the task.">
        <Form.Dropdown.Item value={DEFAULT} title="Selected in Yab" />
        <Form.Dropdown.Item value="claude" title="Claude" />
        <Form.Dropdown.Item value="codex" title="Codex" />
        <Form.Dropdown.Item value="cursor" title="Cursor" />
      </Form.Dropdown>
      <Form.TextField
        id="model"
        title="Model"
        placeholder="The plan's default"
        storeValue
        info="Leave empty unless you want a specific model from the plan."
      />
      <Form.Dropdown id="effort" title="Effort" storeValue>
        <Form.Dropdown.Item value={DEFAULT} title="The Plan's Default" />
        <Form.Dropdown.Item value="low" title="Low" />
        <Form.Dropdown.Item value="medium" title="Medium" />
        <Form.Dropdown.Item value="high" title="High" />
        <Form.Dropdown.Item value="xhigh" title="Extra High" />
        <Form.Dropdown.Item value="max" title="Maximum" />
      </Form.Dropdown>
      <Form.Checkbox
        id="noPerson"
        label="Refuse steps that need me"
        storeValue
        info="When on, the agent refuses sign-ins, approvals and questions instead of waiting for you."
      />
    </Form>
  );
}
