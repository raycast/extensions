import path from "path";
import { Action, ActionPanel, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";

import { hasPassword } from "../keepassxc/cli";
import { getKeepassxcCliErrorMessage, showToastKeepassxcCliErrors } from "../keepassxc/cli-errors";
import type { Database } from "../storage/database-cache";
import { useFormWithToast } from "../utils/form";

interface DatabaseFormProps {
  /** The databases already added */
  databases: Database[];
  /** A function called with the added or edited database */
  onSave: (database: Database) => void;
}

interface DatabaseFormValues {
  file: string[];
  name: string;
  keyFile: string[];
}

/**
 * Form adding or editing a database
 *
 * Its password isn't asked: whether it has one is checked by opening it without
 * one, and it is asked when unlocking the database
 */
function DatabaseForm({
  databases,
  database,
  onSave,
}: DatabaseFormProps & {
  /** The database to edit, if any */
  database?: Database;
}) {
  const { pop } = useNavigation();
  const validateFile = (files?: string[]) => {
    if (!files?.length) return "The database is required";
    if (files[0] !== database?.path && databases.some(({ path }) => path === files[0]))
      return "The database is already added";
  };
  const { handleSubmit, itemProps, refuse, setValidationError, values } = useFormWithToast<DatabaseFormValues>(
    "Can't Save Database",
    {
      initialValues: {
        file: database ? [database.path] : [],
        name: database?.name,
        keyFile: database?.keyFile ? [database.keyFile] : [],
      },
      async onSubmit(value): Promise<void> {
        const fileError = validateFile(value.file);
        if (fileError) return refuse({ file: fileError });
        const file = value.file[0];
        const keyFile = value.keyFile[0] ?? "";
        const toast = await showToast(Toast.Style.Animated, "Saving Database...");
        hasPassword({ path: file, keyFile }).then(
          (hasPassword) => {
            showToast(Toast.Style.Success, "Database Saved");
            onSave({
              name: value.name.trim() || path.basename(file, path.extname(file)),
              path: file,
              keyFile,
              hasPassword,
            });
            pop();
          },
          (error) => {
            const message = getKeepassxcCliErrorMessage(error);
            // the field to fix, if any
            const field =
              message === "Key file not found"
                ? "keyFile"
                : message === "Database not found" || message === "Invalid Database"
                  ? "file"
                  : undefined;
            if (field) {
              toast.hide();
              refuse({ [field]: message });
            } else {
              showToastKeepassxcCliErrors(error);
            }
          },
        );
      },
    },
  );

  return (
    <Form
      navigationTitle={database ? "Edit Database" : "Add Database"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Database" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        title="Database"
        allowMultipleSelection={false}
        {...itemProps.file}
        // checked once picked, not by `validation`: opening the picker blurs it, which would show "required"
        onChange={(files) => {
          itemProps.file.onChange?.(files);
          setValidationError("file", validateFile(files));
        }}
      />
      <Form.TextField
        title="Name"
        placeholder="Name of the file by default"
        {...itemProps.name}
        value={undefined}
        defaultValue={values.name}
      />
      <Form.FilePicker title="Key File" allowMultipleSelection={false} {...itemProps.keyFile} />
      <Form.Description text="✦ The password, if any, is asked when unlocking the database in Search." />
    </Form>
  );
}

/**
 * Action opening the form adding a database
 */
function AddDatabaseAction(props: DatabaseFormProps) {
  return (
    <Action.Push
      title="Add Database"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<DatabaseForm {...props} />}
    />
  );
}

/**
 * Empty view shown when no database is added, with an action to add one
 */
function NoDatabaseView(props: DatabaseFormProps) {
  return (
    <List.EmptyView
      icon={Icon.HardDrive}
      title="No Database"
      description="Add your KeePass database to search it"
      actions={
        <ActionPanel>
          <AddDatabaseAction {...props} />
        </ActionPanel>
      }
    />
  );
}

export { AddDatabaseAction, DatabaseForm, NoDatabaseView };
