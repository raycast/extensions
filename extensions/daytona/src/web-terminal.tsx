import { Action, ActionPanel, Clipboard, Form, Toast, open, showToast } from "@raycast/api";
import { createDaytonaClient } from "./daytona-client";
import { getWebTerminalUrl } from "./dashboard-url";
import { setToastFailure } from "./daytona-toast";
import { startSandbox } from "./sandbox-lifecycle";
import { useSandboxList } from "./use-sandbox-list";

type FormValues = {
  sandboxId: string;
  autoStart?: boolean;
};

export default function WebTerminalCommand() {
  const { sandboxes, isLoading: isLoadingSandboxes, loadingError, loadSandboxes } = useSandboxList();

  async function handleSubmit(values: FormValues) {
    if (isLoadingSandboxes) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Sandboxes are still loading",
        message: "Wait for the list to finish loading, then try again.",
      });
      return;
    }

    if (!values.sandboxId) {
      await showToast({
        style: Toast.Style.Failure,
        title: "No sandboxes available",
        message: "Create a sandbox first, then try again. Daytona v0 sandboxes are not listed.",
      });
      return;
    }

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Opening web terminal",
    });

    try {
      const sandbox = await createDaytonaClient().get(values.sandboxId);

      if (values.autoStart && sandbox.state !== "started") {
        toast.title = "Starting sandbox";

        if (!(await startSandbox(sandbox))) {
          toast.style = Toast.Style.Success;
          toast.title = "Sandbox is waiting to start";
          toast.message = "Open the web terminal once it has started";
          return;
        }
      }

      const url = getWebTerminalUrl(sandbox.id);
      await open(url);

      toast.style = Toast.Style.Success;
      toast.title = "Web terminal opened";
      toast.message = sandbox.name || sandbox.id;
      toast.primaryAction = {
        title: "Copy URL",
        onAction: () => Clipboard.copy(url),
      };
    } catch (error) {
      setToastFailure(toast, "Failed to open web terminal", error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open Web Terminal" onSubmit={handleSubmit} />
          <Action title="Refresh Sandboxes" onAction={loadSandboxes} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="sandboxId"
        title="Sandbox"
        isLoading={isLoadingSandboxes}
        placeholder={isLoadingSandboxes ? "Loading sandboxes..." : "Select a sandbox"}
      >
        {sandboxes.map((sandbox) => (
          <Form.Dropdown.Item
            key={sandbox.id}
            value={sandbox.id}
            title={sandbox.name || sandbox.id}
            icon={sandbox.state === "started" ? "🟢" : "⚪"}
          />
        ))}
      </Form.Dropdown>

      {loadingError ? (
        <Form.Description
          title="Sandbox Loading Error"
          text={`Could not load sandboxes: ${loadingError}. Use Refresh Sandboxes and try again.`}
        />
      ) : null}

      <Form.Checkbox
        id="autoStart"
        title="Auto Start Sandbox"
        label="Start sandbox automatically if it is stopped"
        defaultValue={true}
      />
      <Form.Description
        title="Info"
        text="Opens the Terminal tab of the sandbox in the Daytona dashboard. Sign in to Daytona in your browser first."
      />
    </Form>
  );
}
