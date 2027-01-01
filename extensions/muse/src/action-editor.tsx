import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { assistant } from "./assistant";
import { maxInstruction, QuickAction } from "./request";

const namePlaceholder = "Summarize in Chinese";

type Props = {
  initial?: QuickAction;
  delivery?: string;
  submit: (value: QuickAction) => Promise<boolean>;
  saveAs?: (value: QuickAction) => Promise<boolean>;
};

export function ActionEditor({ initial, delivery, submit, saveAs }: Props) {
  const [saveCopy, setSaveCopy] = useState(false);
  const sending = Boolean(delivery) && !saveCopy;
  const [working, setWorking] = useState(false);
  const busy = useRef(false);

  const { itemProps, handleSubmit, setValidationError } = useForm<QuickAction>({
    initialValues: { title: delivery ? "" : (initial?.title ?? ""), instruction: initial?.instruction ?? "" },
    validation: {
      title(value) {
        const title = value?.trim();
        if (!title || title.length > 60 || /[\r\n\0]/.test(title)) return "Enter a name of up to 60 characters.";
      },
      instruction(value) {
        const instruction = value?.trim();
        if (!instruction || instruction.length > maxInstruction || instruction.includes("\0")) {
          return "Enter a request of up to 8,000 characters.";
        }
      },
    },
    async onSubmit(action) {
      busy.current = true;
      setWorking(true);
      try {
        if (saveCopy && saveAs) return await saveAs(action);
        return await submit(action);
      } catch {
        if (sending) {
          await showFailureToast("Check Mail’s Outbox and Sent folders before retrying.", {
            title: "Check Apple Mail.",
          });
        } else {
          await showFailureToast("Reopen the menu to check your saved actions.", {
            title: "Could not save this quick action.",
          });
        }
        return false;
      } finally {
        busy.current = false;
        setWorking(false);
      }
    },
  });

  function onSubmit(values: Form.Values) {
    if (busy.current) return false;
    // Do not send if Raycast submits a checkbox change before the form has rerendered.
    if (saveAs && Boolean(values.saveCopy) !== saveCopy) return false;
    const title = sending ? initial?.title || "Custom Request" : String(values.title || "").trim();
    const instruction = String(values.instruction || "").trim();
    return handleSubmit({ title, instruction });
  }

  return (
    <Form
      isLoading={working}
      navigationTitle={
        sending ? `Request for ${assistant.name}` : initial && !saveCopy ? "Edit Quick Action" : "New Quick Action"
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={sending ? `Send to ${assistant.name}` : "Save Quick Action"}
            icon={sending ? Icon.Envelope : Icon.SaveDocument}
            onSubmit={onSubmit}
          />
        </ActionPanel>
      }
    >
      {delivery ? (
        <Form.Description text={saveCopy ? "Give this request a name to reuse it with future captures." : delivery} />
      ) : (
        <Form.TextField {...itemProps.title} title="Name" placeholder={namePlaceholder} autoFocus />
      )}
      <Form.TextArea
        {...itemProps.instruction}
        title="Request"
        placeholder={`What should ${assistant.name} do with this?`}
        autoFocus={Boolean(delivery)}
      />
      {saveAs && (
        <Form.Checkbox
          id="saveCopy"
          label="Save as a new quick action"
          value={saveCopy}
          onChange={(checked) => {
            if (!checked) setValidationError("title", undefined);
            setSaveCopy(checked);
          }}
        />
      )}
      {saveCopy && <Form.TextField {...itemProps.title} title="Name" placeholder={namePlaceholder} />}
      <Form.Description
        text={
          sending
            ? "Press ⌘ Return to send this request and the current capture through Apple Mail."
            : "Press ⌘ Return to save the name and request for both commands. This does not send anything or save the capture."
        }
      />
    </Form>
  );
}
