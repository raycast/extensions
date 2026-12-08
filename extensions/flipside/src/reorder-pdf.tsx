import { Action, ActionPanel, Form, Icon, Toast, open, popToRoot, showHUD, showToast } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { readFile } from "fs/promises";
import { basename, dirname } from "path";
import { reorderConcatenated } from "./lib/pdf";
import { defaultSaveDir, getPrefs, writeFileUnique } from "./lib/util";

interface FormValues {
  file: string[];
  backOrder: string;
}

export default function Command() {
  const prefs = getPrefs();

  const { handleSubmit, itemProps } = useForm<FormValues>({
    initialValues: {
      backOrder: "forward",
    },
    validation: {
      file: FormValidation.Required,
    },
    async onSubmit(values) {
      const input = values.file[0];
      const toast = await showToast({ style: Toast.Style.Animated, title: "Reordering pages…" });
      try {
        const bytes = new Uint8Array(await readFile(input));
        const reordered = await reorderConcatenated(bytes, values.backOrder === "reversed");

        const base = basename(input).replace(/\.pdf$/i, "");
        const folder = prefs.saveDirectory?.trim() ? prefs.saveDirectory : dirname(input) || defaultSaveDir(prefs);
        const out = await writeFileUnique(folder, `${base}-ordered`, ".pdf", reordered);

        toast.style = Toast.Style.Success;
        toast.title = "Saved reordered PDF";
        toast.message = out;
        if (prefs.openAfterSave) await open(out);
        await showHUD(`Saved ${basename(out)}`);
        await popToRoot();
      } catch (e) {
        await toast.hide();
        await showFailureToast(e, { title: "Could not reorder PDF" });
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Reorder & Save" icon={Icon.Shuffle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Reorder Scanned PDF"
        text="Turns a concatenated front/back PDF (all fronts, then all backs) into correct page order."
      />
      <Form.FilePicker
        title="PDF File"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        {...itemProps.file}
      />
      <Form.Dropdown title="Back Pages Order" {...itemProps.backOrder}>
        <Form.Dropdown.Item value="forward" title="Forward (1,3,5… then 2,4,6…)" />
        <Form.Dropdown.Item value="reversed" title="Reversed (backs scanned after flipping the stack)" />
      </Form.Dropdown>
    </Form>
  );
}
