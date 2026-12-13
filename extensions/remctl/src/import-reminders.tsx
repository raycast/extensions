import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { readFile } from "node:fs/promises";
import { runRemctl } from "./lib/remctl";
import { refreshEverything } from "./lib/store";
import { withRemctl } from "./components/SetupScreen";

type Values = { file: string[]; dryRun: boolean };

/** `remctl import`: validates the whole file first, and can stop there. */
function Command() {
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { dryRun: true },
    validation: { file: (value) => (value?.length ? undefined : "Choose a JSON file") },
    onSubmit: async ({ file, dryRun }) => {
      const toast = await showToast({ style: Toast.Style.Animated, title: dryRun ? "Checking…" : "Importing…" });
      const input = await readFile(file[0], "utf8");
      const result = await runRemctl(["import", "-", ...(dryRun ? ["--dry-run"] : [])], { input });
      const summary = result.json as
        { status?: string; count?: number; created?: number; errors?: unknown[] } | undefined;
      if (result.exitCode === 0) {
        toast.style = Toast.Style.Success;
        toast.title = dryRun
          ? `Valid: ${summary?.count ?? 0} reminders`
          : `Imported ${summary?.created ?? 0} reminders`;
        if (!dryRun) refreshEverything();
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = summary?.status === "partial" ? `Imported ${summary.created} of them` : "The file has problems";
        toast.message = result.stderr.trim().split("\n").slice(-3).join("\n");
      }
    },
  });
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="A JSON array of reminders, such as a RemCTL export. Supported fields: title, list, notes, due, priority, url, recurrence, alarm, flagged." />
      <Form.FilePicker title="File" allowMultipleSelection={false} canChooseDirectories={false} {...itemProps.file} />
      <Form.Checkbox
        label="Only check the file"
        info="Validate every row without creating anything."
        {...itemProps.dryRun}
      />
    </Form>
  );
}

export default withRemctl(Command);
