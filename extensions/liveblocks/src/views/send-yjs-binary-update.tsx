import { Form, ActionPanel, Action, showToast, Toast, Icon } from "@raycast/api";
import { useState } from "react";

import { sendYjsBinaryUpdate } from "../api";

interface CommandForm {
  roomId: string;
  type: "LiveObject";
  payload: string;
}

export default function Command({ roomId }: { roomId: string }) {
  const [payload, setPayload] = useState("");

  async function handleSubmit(values: CommandForm) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Sending Yjs binary update...",
    });

    if (values.payload == "") {
      toast.style = Toast.Style.Failure;
      toast.title = "Payload is required";
      return;
    }

    const data = Uint8Array.from(Buffer.from(values.payload, "base64"));

    try {
      await sendYjsBinaryUpdate(roomId, data);

      toast.style = Toast.Style.Success;
      toast.title = "Yjs binary update sent";
      setPayload("");
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Unable to send Yjs binary update";
      toast.message = error instanceof Error ? error.message : undefined;
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Yjs Binary Update" onSubmit={handleSubmit} icon={Icon.Plus} />
        </ActionPanel>
      }
    >
      <Form.TextArea id="payload" title="Payload" value={payload} onChange={setPayload} placeholder="Enter Payload" />
    </Form>
  );
}
