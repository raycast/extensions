import { useState } from "react";
import { Action, ActionPanel, Form, Icon, type Keyboard, showToast, Toast } from "@raycast/api";

import { checkPasswords } from "../keepassxc/cli";
import { showToastKeepassxcCliErrors } from "../keepassxc/cli-errors";
import type { Database } from "../storage/database-cache";
import { useFormWithToast } from "../utils/form";
import { truncate } from "../utils/text";

/** The shortcut of the "Unlock Database(s)" actions */
const UNLOCK_DATABASE_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "l" },
  Windows: { modifiers: ["ctrl"], key: "l" },
};

interface UnlockDatabaseProps {
  /** The locked databases */
  databases: Database[];
  /** A function called with the passwords of the unlocked databases, by path */
  onUnlock: (passwords: Record<string, string>) => void;
  /** A function unlocking the databases with Quick Unlock, if they're locked behind it */
  onQuickUnlock?: () => void;
  /** A function showing the unlock form of the databases still locked, from the toast reporting them */
  onShowUnlockForm: () => void;
}

/**
 * Form unlocking the locked databases
 *
 * Has a password field per locked database. Checks the filled passwords on submit,
 * and unlocks the databases of the valid ones. If none is valid, the error of each one is shown under its field.
 * Otherwise, the databases still locked are reported in a toast, as the form
 * closes, with an action unlocking them. An empty field keeps its database locked
 */
function UnlockDatabase({ databases, onUnlock, onQuickUnlock, onShowUnlockForm }: UnlockDatabaseProps) {
  const [showPassword, setShowPassword] = useState(false);
  // the typed passwords, set when showing or hiding them: the swapped fields start from them
  const [typedPasswords, setTypedPasswords] = useState<Record<string, string>>({});
  const { handleSubmit, itemProps, refuse, values } = useFormWithToast<Record<string, string>>("Can't Unlock", {
    async onSubmit(values): Promise<void> {
      const filledDatabases = databases.filter((database) => values[database.path]);
      if (filledDatabases.length === 0) {
        return refuse(Object.fromEntries(databases.map(({ path }) => [path, "The password is required"])));
      }
      const toast = await showToast(Toast.Style.Animated, "Unlocking...");
      const { unlocked, failed } = await checkPasswords(filledDatabases, values);
      if (unlocked.length === 0) {
        await toast.hide();
        // only a wrong password can be fixed in the form
        const wrongPasswords = failed.filter(({ message }) => message === "Invalid Credentials");
        failed
          .filter((failure) => !wrongPasswords.includes(failure))
          .forEach(({ database, error }) => showToastKeepassxcCliErrors(error, database.name));
        if (wrongPasswords.length > 0)
          refuse(Object.fromEntries(wrongPasswords.map(({ database, message }) => [database.path, message])));
        return;
      }
      if (failed.length > 0) {
        // the form closes once a database is unlocked: the errors can't be shown under the fields
        showToast({
          style: Toast.Style.Failure,
          // the message is shown only when the toast is expanded: the names go in the title
          title: `Still Locked: ${failed.map(({ database }) => database.name).join(", ")}`,
          message:
            failed.length > 1
              ? failed.map(({ database, message }) => `${database.name}: ${message}`).join(", ")
              : failed[0].message,
          primaryAction: {
            title: failed.length > 1 ? "Unlock Databases" : "Unlock Database",
            shortcut: UNLOCK_DATABASE_SHORTCUT,
            onAction: (toast) => {
              toast.hide();
              onShowUnlockForm();
            },
          },
        });
      } else {
        showToast(Toast.Style.Success, unlocked.length > 1 ? "Databases Unlocked" : "Database Unlocked");
      }
      onUnlock(Object.fromEntries(unlocked.map(({ path }) => [path, values[path]])));
    },
  });

  const PasswordInput = showPassword ? Form.TextField : Form.PasswordField;

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Unlock" icon={Icon.LockUnlocked} onSubmit={handleSubmit} />
          {onQuickUnlock && (
            <Action
              title="Quick Unlock"
              icon={Icon.Fingerprint}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "enter" },
                Windows: { modifiers: ["ctrl", "shift"], key: "enter" },
              }}
              onAction={onQuickUnlock}
            />
          )}
          <Action
            title={showPassword ? "Hide Password" : "Show Password"}
            icon={showPassword ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "i" }, Windows: { modifiers: ["ctrl"], key: "i" } }}
            onAction={() => {
              setTypedPasswords(values);
              setShowPassword(!showPassword);
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          databases.length > 1
            ? "Your KeePass databases are currently locked. Insert the passwords of the ones to unlock."
            : "Your KeePass database is currently locked. Insert its password to unlock it."
        }
      />
      {databases.map((database) => (
        <PasswordInput
          key={database.path}
          title={truncate(database.name, 20)}
          placeholder="Database password"
          {...itemProps[database.path]}
          value={undefined}
          defaultValue={typedPasswords[database.path]}
        />
      ))}
      {/* one description, a line per note (U+2028, as Raycast ignores \n): separate ones leave large gaps */}
      <Form.Description
        text={[
          databases.length > 1 &&
            "✦ Leave a field empty to keep its database locked. You can unlock it later from Search.",
          onQuickUnlock && "✦ Quick Unlock (⌘⇧⏎) reopens the previously unlocked database(s) with Touch ID.",
          "⛊ Passwords will be stored in Raycast's local encrypted storage.",
        ]
          .filter(Boolean)
          .join("\u2028\u2028")}
      />
    </Form>
  );
}

export { UNLOCK_DATABASE_SHORTCUT, UnlockDatabase };
