import { useEffect, useRef, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { importBindings, parseImportPayload, readBindings } from "../bindings";

type ImportFormValues = {
  json: string;
};

export function ImportForm({ onImport }: { onImport: () => Promise<unknown> }) {
  const { pop } = useNavigation();
  const [overwrite, setOverwrite] = useState(false);
  const userEditedRef = useRef(false);

  const { handleSubmit, itemProps, setValidationError, setValue } = useForm<ImportFormValues>({
    initialValues: {
      json: "",
    },
    validation: {
      json: (value) =>
        value && parseImportPayload(value) ? undefined : "Paste a valid Chat Shortcuts for Discord JSON export.",
    },
    async onSubmit(values) {
      if (overwrite) {
        const parsed = parseImportPayload(values.json);
        if (parsed) {
          let existingNicknames: Set<string>;
          try {
            existingNicknames = new Set((await readBindings()).map((item) => item.nickname));
          } catch (caught) {
            await showFailureToast(caught, {
              title: "Could Not Check Existing Shortcuts",
            });
            return false;
          }
          const conflicts = parsed.entries.filter((entry) => existingNicknames.has(entry.nickname)).length;
          if (conflicts > 0) {
            const confirmed = await confirmAlert({
              title: "Overwrite Existing Shortcuts?",
              message: `Replace ${conflicts} existing saved shortcut${conflicts === 1 ? "" : "s"} with matching nicknames?`,
              icon: Icon.ExclamationMark,
              primaryAction: {
                title: "Import and Overwrite",
                style: Alert.ActionStyle.Destructive,
              },
              dismissAction: {
                title: "Cancel",
                style: Alert.ActionStyle.Cancel,
              },
            });
            if (!confirmed) return false;
          }
        }
      }

      let result;
      try {
        result = await importBindings(values.json, { overwrite });
      } catch (caught) {
        await showFailureToast(caught, {
          title: "Could Not Import Shortcuts",
        });
        await Promise.resolve(onImport()).catch(() => undefined);
        return false;
      }

      const parts = [`${result.added} added`];
      if (result.updated > 0) parts.push(`${result.updated} updated`);
      if (result.skipped > 0) parts.push(`${result.skipped} skipped`);
      await showToast({
        style: Toast.Style.Success,
        title: "Shortcuts Imported",
        message: parts.join(", "),
      });
      await onImport();
      pop();
    },
  });

  useEffect(() => {
    let cancelled = false;

    void Clipboard.readText()
      .then((text) => {
        if (cancelled || userEditedRef.current || !text) return;
        if (parseImportPayload(text)) {
          setValue("json", text);
          setValidationError("json", undefined);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [setValidationError, setValue]);

  return (
    <Form
      navigationTitle="Import Shortcuts"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import Shortcuts" icon={Icon.Download} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        {...itemProps.json}
        title="Shortcuts JSON"
        placeholder='{"version": 1, "shortcuts": […]}'
        info="Paste JSON copied from Export Shortcuts as JSON."
        onChange={(nextValue) => {
          userEditedRef.current = true;
          itemProps.json.onChange?.(nextValue);
        }}
      />
      <Form.Checkbox id="overwrite" label="Overwrite existing nicknames" value={overwrite} onChange={setOverwrite} />
      <Form.Description text="Valid entries are merged into local storage. Invalid or duplicate entries are skipped." />
    </Form>
  );
}
