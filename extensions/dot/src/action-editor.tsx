import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { useRef, useState } from "react";
import { maxInstruction, QuickAction } from "./request";

const namePlaceholder = "Summarize in English";

type Props = {
  initial?: QuickAction;
  delivery?: string;
  submit: (value: QuickAction) => Promise<boolean>;
  saveAs?: (value: QuickAction) => Promise<boolean>;
};

export function ActionEditor({ initial, delivery, submit, saveAs }: Props) {
  const [saveCopy, setSaveCopy] = useState(false);
  const sending = Boolean(delivery) && !saveCopy;
  const [errors, setErrors] = useState<Partial<QuickAction>>({});
  const [working, setWorking] = useState(false);
  const busy = useRef(false);

  async function onSubmit(values: Form.Values) {
    if (busy.current) return false;
    // Do not send if Raycast submits a checkbox change before the form has rerendered.
    if (saveAs && Boolean(values.saveCopy) !== saveCopy) return false;
    const title = sending ? initial?.title || "Custom Request" : String(values.title || "").trim();
    const instruction = String(values.instruction || "").trim();
    const invalid: Partial<QuickAction> = {};
    if (!title || title.length > 60 || /[\r\n\0]/.test(title)) invalid.title = "Enter a name of up to 60 characters.";
    if (!instruction || instruction.length > maxInstruction || instruction.includes("\0")) {
      invalid.instruction = "Enter a request of up to 8,000 characters.";
    }
    setErrors(invalid);
    if (invalid.title || invalid.instruction) return false;
    busy.current = true;
    setWorking(true);
    try {
      if (saveCopy && saveAs) return await saveAs({ title, instruction });
      return await submit({ title, instruction });
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: sending ? "Check Apple Mail before retrying." : "Could not save this quick action.",
      });
      return false;
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  return (
    <Form
      isLoading={working}
      navigationTitle={sending ? "Request for Dot" : initial && !saveCopy ? "Edit Quick Action" : "New Quick Action"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={sending ? "Send to Dot" : "Save Quick Action"}
            icon={sending ? Icon.Envelope : Icon.SaveDocument}
            onSubmit={onSubmit}
          />
        </ActionPanel>
      }
    >
      {delivery ? (
        <Form.Description text={saveCopy ? "Give this request a name to reuse it with future captures." : delivery} />
      ) : (
        <Form.TextField
          id="title"
          title="Name"
          defaultValue={initial?.title}
          placeholder={namePlaceholder}
          error={errors.title}
          autoFocus
        />
      )}
      <Form.TextArea
        id="instruction"
        title="Request"
        defaultValue={initial?.instruction}
        placeholder="What should Dot do with this?"
        error={errors.instruction}
        autoFocus={Boolean(delivery)}
      />
      {saveAs && (
        <Form.Checkbox id="saveCopy" label="Save as a new quick action" value={saveCopy} onChange={setSaveCopy} />
      )}
      {saveCopy && <Form.TextField id="title" title="Name" placeholder={namePlaceholder} error={errors.title} />}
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
