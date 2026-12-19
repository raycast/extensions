import { Action, ActionPanel, Form, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useState } from "react";
import {
  addPassword,
  getPasswordIcon,
  type SavedPassword,
  updatePassword,
  validateEmoji,
  validatePassword,
} from "../lib/passwords";

const CUSTOM_EMOJI = "custom-emoji";
const EMOJI_OPTIONS = [
  { emoji: "🏦", title: "Bank" },
  { emoji: "💳", title: "Credit Card" },
  { emoji: "💰", title: "Money" },
  { emoji: "🧾", title: "Receipt" },
  { emoji: "📄", title: "Document" },
  { emoji: "📁", title: "Folder" },
  { emoji: "💼", title: "Work" },
  { emoji: "🏠", title: "Home" },
  { emoji: "🚗", title: "Car" },
  { emoji: "🏥", title: "Health" },
  { emoji: "✈️", title: "Travel" },
  { emoji: "🎓", title: "Education" },
  { emoji: "🔑", title: "Key" },
  { emoji: "🔒", title: "Lock" },
  { emoji: "🛡️", title: "Shield" },
  { emoji: "⭐", title: "Star" },
  { emoji: "❤️", title: "Heart" },
];
const ICON_OPTIONS = [
  ...new Map(
    Object.entries(Icon).map(([name, icon]) => [
      icon,
      {
        icon,
        title: name.replace(/([a-z0-9])([A-Z])/g, "$1 $2"),
      },
    ]),
  ).values(),
]
  .filter(({ icon }) => icon !== Icon.Key)
  .sort((a, b) => a.title.localeCompare(b.title));

interface PasswordFormValues {
  name: string;
  password: string;
}

export default function PasswordForm({ entry, onSaved }: { entry?: SavedPassword; onSaved: () => void }) {
  const savedIcon = getPasswordIcon(entry?.icon);
  const isCustomEmoji = !validateEmoji(savedIcon) && !EMOJI_OPTIONS.some(({ emoji }) => emoji === savedIcon);
  const [isSaving, setIsSaving] = useState(false);
  const [icon, setIcon] = useState(isCustomEmoji ? CUSTOM_EMOJI : savedIcon);
  const [customEmoji, setCustomEmoji] = useState(isCustomEmoji ? savedIcon : "");
  const [emojiError, setEmojiError] = useState<string>();
  const { handleSubmit, itemProps } = useForm<PasswordFormValues>({
    initialValues: { name: entry?.name ?? "", password: entry?.password ?? "" },
    async onSubmit(values) {
      if (isSaving) return;
      if (icon === CUSTOM_EMOJI) {
        const error = validateEmoji(customEmoji);
        setEmojiError(error);
        if (error) return;
      }
      setIsSaving(true);
      try {
        const selectedIcon = icon === CUSTOM_EMOJI ? customEmoji : icon;
        if (entry) {
          await updatePassword(entry.id, values.name, values.password, selectedIcon);
        } else {
          await addPassword(values.name, values.password, selectedIcon);
        }
        await showToast({
          style: Toast.Style.Success,
          title: entry ? "Password updated" : "Password saved",
          message: values.name.trim(),
        });
        onSaved();
      } catch (error) {
        await showFailureToast(error, { title: "Could not save password" });
      } finally {
        setIsSaving(false);
      }
    },
    validation: {
      name: (value) => (value?.trim() ? undefined : "Enter a name for this password"),
      password: (value) => validatePassword(value ?? ""),
    },
  });

  return (
    <Form
      navigationTitle={entry ? "Edit Password" : "Add Password"}
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Password" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="e.g. Bank statements" {...itemProps.name} />
      <Form.PasswordField
        title="Password"
        info="Saved passwords are tried automatically when you run Unlock PDF. Spaces are preserved."
        {...itemProps.password}
      />
      <Form.Dropdown
        id="icon"
        title="Icon or Emoji"
        value={icon}
        onChange={setIcon}
        info="Choose an icon or emoji to identify this password in your lists."
      >
        <Form.Dropdown.Item value={Icon.Key} title="Key (Default)" icon={Icon.Key} />
        <Form.Dropdown.Item value={CUSTOM_EMOJI} title="Custom Emoji…" icon={Icon.Emoji} />
        <Form.Dropdown.Section title="Emojis">
          {EMOJI_OPTIONS.map(({ emoji, title }) => (
            <Form.Dropdown.Item key={emoji} value={emoji} title={title} icon={emoji} />
          ))}
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="Raycast Icons">
          {ICON_OPTIONS.map(({ icon: optionIcon, title }) => (
            <Form.Dropdown.Item key={optionIcon} value={optionIcon} title={title} icon={optionIcon} />
          ))}
        </Form.Dropdown.Section>
      </Form.Dropdown>
      {icon === CUSTOM_EMOJI && (
        <Form.TextField
          id="customEmoji"
          title="Custom Emoji"
          placeholder="e.g. 🦊"
          value={customEmoji}
          error={emojiError}
          onChange={(value) => {
            setCustomEmoji(value);
            setEmojiError(undefined);
          }}
          onBlur={() => setEmojiError(validateEmoji(customEmoji))}
          info={
            process.platform === "win32"
              ? "Press Windows + period to open the emoji picker, or paste a single emoji."
              : "Press Control + Command + Space to open the emoji picker, or paste a single emoji."
          }
        />
      )}
      <Form.Description text="Passwords are saved in Raycast's local encrypted storage, shared by this extension's commands." />
    </Form>
  );
}
