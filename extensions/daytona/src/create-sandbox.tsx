import { Action, ActionPanel, Form, Toast, showToast } from "@raycast/api";
import { useState } from "react";
import { setSandboxCreatedToast, setToastFailure } from "./daytona-toast";
import { createSandbox } from "./sandbox-lifecycle";

type FormValues = {
  name: string;
  image: string;
  ephemeral: string;
  lifetimeHours: string;
  cpu: string;
  memory: string;
  disk: string;
};

export default function CreateSandboxCommand() {
  const [isCreating, setIsCreating] = useState(false);

  function parseOptionalInteger(value: string, label: string): number | undefined {
    const trimmed = value.trim();
    if (!trimmed) return undefined;

    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 1) {
      throw new Error(`${label} must be an integer >= 1`);
    }

    return parsed;
  }

  function parseOptionalGib(value: string, label: string): number | undefined {
    const gib = parseOptionalInteger(value, label);
    return gib && gib * 1024;
  }

  async function handleSubmit(values: FormValues) {
    if (isCreating) return;

    setIsCreating(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating sandbox" });

    try {
      const sandbox = await createSandbox({
        name: values.name.trim() || undefined,
        image: values.image.trim() || undefined,
        ephemeral: values.ephemeral === "true",
        lifetimeHours: Number(values.lifetimeHours),
        resources: {
          cpu: parseOptionalInteger(values.cpu, "CPU"),
          memoryMib: parseOptionalGib(values.memory, "Memory"),
          diskMib: parseOptionalGib(values.disk, "Disk"),
        },
      });

      setSandboxCreatedToast(toast, sandbox);
    } catch (error) {
      setToastFailure(toast, "Failed to create sandbox", error);
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <Form
      isLoading={isCreating}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Sandbox" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" placeholder="my-awesome-sandbox" />
      <Form.TextField
        id="image"
        title="Image"
        placeholder="Image name (empty for the Daytona default)"
        info="An image made on Daytona v2, for example with Create Image. Snapshots from Daytona v0 cannot be started yet."
      />
      <Form.Separator />
      <Form.Dropdown id="ephemeral" title="Ephemeral Sandbox" defaultValue="false">
        <Form.Dropdown.Item title="Enabled" value="true" />
        <Form.Dropdown.Item title="Disabled" value="false" />
      </Form.Dropdown>
      <Form.Dropdown id="lifetimeHours" title="Lifetime" defaultValue="24">
        <Form.Dropdown.Item title="1 Hour" value="1" />
        <Form.Dropdown.Item title="4 Hours" value="4" />
        <Form.Dropdown.Item title="8 Hours" value="8" />
        <Form.Dropdown.Item title="24 Hours" value="24" />
      </Form.Dropdown>
      <Form.Description text="A sandbox stops after 15 minutes without activity, and at the end of its lifetime even while you use it. The lifetime starts again on every start. A stopped sandbox keeps its disk and can be started again. An ephemeral sandbox is deleted instead." />
      <Form.Separator />
      <Form.TextField id="cpu" title="CPU Cores" placeholder="Integer value (e.g. 2)" />
      <Form.TextField id="memory" title="Memory (GiB)" placeholder="Integer value (e.g. 4)" />
      <Form.TextField id="disk" title="Disk (GiB)" placeholder="Integer value (e.g. 10)" />
    </Form>
  );
}
