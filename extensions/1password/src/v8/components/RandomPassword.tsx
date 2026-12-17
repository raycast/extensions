import { Action, ActionPanel, Clipboard, Form, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { useCachedState, useForm } from "@raycast/utils";
import { useEffect, useState } from "react";

import { Item } from "../types";
import { isWindows, op } from "../utils";

import Shortcut = Keyboard.Shortcut;
import Style = Toast.Style;

type PasswordSettings = {
  length: string;
  numbers: boolean;
  symbols: boolean;
};

type RandomPasswordProps = PasswordSettings & {
  useAsDefault: boolean;
};

const DEFAULT_SETTINGS: PasswordSettings = { length: "12", numbers: true, symbols: true };

export function RandomPassword() {
  const [isLoading, setIsLoading] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState<null | string>(null);
  const [savedSettings, setSavedSettings] = useCachedState<PasswordSettings | null>(
    "password_generator_settings",
    null,
  );
  const { handleSubmit, itemProps, values } = useForm<RandomPasswordProps>({
    initialValues: {
      ...(savedSettings ?? DEFAULT_SETTINGS),
      useAsDefault: savedSettings !== null,
    },
    onSubmit: async (values) => {
      setIsLoading(true);
      setGeneratedPassword(null);
      const toast = await showToast(Style.Animated, "Generating password...", "Please wait a moment");
      const args = ["letters", values.length];

      if (values.numbers) args.push("digits");
      if (values.symbols) args.push("symbols");

      try {
        // https://1password.community/discussion/139189/feature-request-generate-random-passwords-with-cli-via-dedicated-command-e-g-op-generate
        // Stays on the synchronous helper: `op item create` reads a piped stdin, so it needs
        // `stdio: ["ignore", ...]`, which the async `execFile`-based path cannot express.
        const stdout = op(
          [
            "item",
            "create",
            "--dry-run",
            "--category",
            "Password",
            `--generate-password=${args.join(",")}`,
            "--format",
            "json",
          ],
          { stdio: ["ignore", "pipe", "pipe"] },
        );
        const item: Item = JSON.parse(stdout);
        const password = item.fields
          ?.filter((field) => field.id === "password")
          .filter(Boolean)
          .map((v) => v.value)
          .at(0);

        setGeneratedPassword(password || "ERROR");
        // Clipboard.copy closes main window on Windows: https://github.com/raycast/extensions/issues/26731
        if (!isWindows) {
          await Clipboard.copy(password || "", { concealed: true });
        }
        toast.style = Style.Success;
        toast.title = isWindows ? "Password generated!" : "Copied to clipboard!";
        toast.message = "";
      } catch (e) {
        toast.style = Style.Failure;
        toast.title = "Failed to generate password";
        if (e instanceof Error) {
          toast.message = e.message;
          toast.primaryAction = {
            onAction: async (toast) => {
              await Clipboard.copy((e as Error).message);
              await toast.hide();
            },
            title: "Copy logs",
          };
        }
      } finally {
        setIsLoading(false);
      }
    },
    validation: {
      length: (value) => {
        if (value && isNaN(parseInt(value))) {
          return "Must be a number";
        }

        if (value && (parseInt(value) < 4 || parseInt(value) > 64)) {
          return "Password length must be between 5 and 64 characters";
        } else if (!value) {
          return "The item is required";
        }
      },
    },
  });

  useEffect(() => {
    handleSubmit(values);
  }, []);

  useEffect(() => {
    const length = Number(values.length);
    const isValidLength = /^\d+$/.test(values.length) && length >= 4 && length <= 64;

    if (values.useAsDefault) {
      if (isValidLength) {
        setSavedSettings({ length: values.length, numbers: values.numbers, symbols: values.symbols });
      }
    } else {
      setSavedSettings(null);
    }
  }, [values.useAsDefault, values.length, values.numbers, values.symbols]);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Key}
            onSubmit={handleSubmit}
            shortcut={Shortcut.Common.Refresh}
            title={"Regenerate Password"}
          />
          {generatedPassword && (
            <Action.CopyToClipboard
              concealed={true}
              content={generatedPassword || ""}
              icon={Icon.Clipboard}
              shortcut={Shortcut.Common.Copy}
            />
          )}
        </ActionPanel>
      }
      isLoading={isLoading}
      navigationTitle={"Customize your password"}
    >
      <Form.Description text={`${generatedPassword || "Generating..."}\n\n\n`} title={"🔑 Password"} />

      <Form.Separator />
      <Form.TextField title="Characters" {...itemProps.length} />
      <Form.Checkbox label={"0123456789"} title="Numbers" {...itemProps.numbers} />
      <Form.Checkbox label={"!@.-_*"} title="Symbols" {...itemProps.symbols} />
      <Form.Checkbox
        info="Remember these settings the next time you generate a password"
        label={"Use as default"}
        {...itemProps.useAsDefault}
      />
    </Form>
  );
}
