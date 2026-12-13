import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { DebuggingBugReportingActionSection } from "~/components/actions";
import { FOLDER_OPTIONS } from "~/constants/general";
import { useBitwarden } from "~/context/bitwarden";
import { useVaultContext } from "~/context/vault";
import { Item, ItemType } from "~/types/vault";
import { getDisplayableErrorMessage } from "~/utils/errors";
import { getPasswordGeneratorOptions } from "~/utils/passwords";
import { CustomFields, SecretControl, SpecFields } from "./EditItemFields";
import {
  applyEditItemValues,
  assertUnchangedSince,
  EditItemValues,
  getEditableSection,
  getSecretFieldIds,
  sectionFieldId,
  toEditItemValues,
  URIS_ID,
} from "./editItemValues";

const TOGGLE_SECRETS_SHORTCUT: Keyboard.Shortcut = {
  macOS: { key: "e", modifiers: ["opt"] },
  Windows: { key: "e", modifiers: ["alt"] },
};
const GENERATE_PASSWORD_SHORTCUT: Keyboard.Shortcut = {
  macOS: { key: "g", modifiers: ["opt"] },
  Windows: { key: "g", modifiers: ["alt"] },
};
const PASSWORD_ID = sectionFieldId("login", "password");
const PERMISSION_HINT = "Make sure you have permission to change this item";

function EditItemForm({ itemId }: { itemId: string }) {
  const bitwarden = useBitwarden();
  const { pop } = useNavigation();
  const [item, setItem] = useState<Item>();

  useEffect(() => {
    async function loadItem() {
      try {
        const { result, error } = await bitwarden.getItem(itemId);
        if (error) throw error;
        setItem(result);
      } catch (error) {
        await showToast(Toast.Style.Failure, "Failed to load item", getDisplayableErrorMessage(error));
        pop();
      }
    }
    void loadItem();
  }, [itemId]);

  if (!item) return <Form isLoading />;
  return <EditItemFormContent item={item} />;
}

function pickSecrets(item: Item, defaults: EditItemValues): Record<string, string> {
  return Object.fromEntries(getSecretFieldIds(item).map((id) => [id, String(defaults[id] ?? "")]));
}

function EditItemFormContent({ item }: { item: Item }) {
  const bitwarden = useBitwarden();
  const { folders, loadItems } = useVaultContext();
  const { pop } = useNavigation();
  const [defaults] = useState(() => toEditItemValues(item));
  const [secretValues, setSecretValues] = useState(() => pickSecrets(item, defaults));
  const [isShown, setIsShown] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string>();

  const secrets: SecretControl = {
    isShown,
    values: secretValues,
    onChange: (id, value) => setSecretValues((previous) => ({ ...previous, [id]: value })),
  };
  const editable = getEditableSection(item.type);
  const isLogin = item.type === ItemType.LOGIN;

  async function onSubmit(values: EditItemValues) {
    if (!String(values.name ?? "").trim()) {
      setNameError("Name is required");
      return;
    }
    const toast = await showToast({ title: "Saving item...", style: Toast.Style.Animated });
    setIsSubmitting(true);
    try {
      const allValues = { ...values, ...secretValues };
      const { error } = await bitwarden.editItem(item.id, (current) => {
        assertUnchangedSince(item, current);
        return applyEditItemValues(current, allValues);
      });
      if (error) throw error;

      toast.style = Toast.Style.Success;
      toast.title = "Item saved";
      toast.message = String(values.name);
      await loadItems({ suppressErrorToast: true });
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to save item";
      toast.message = getDisplayableErrorMessage(error) ?? PERMISSION_HINT;
    } finally {
      setIsSubmitting(false);
    }
  }

  async function moveToTrash() {
    const hasConfirmed = await confirmAlert({
      title: `Move "${item.name}" to Trash?`,
      message: "You can restore it from the trash in Bitwarden.",
      icon: Icon.Trash,
      primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
    });
    if (!hasConfirmed) return;

    const toast = await showToast({ title: "Moving item to trash...", style: Toast.Style.Animated });
    setIsSubmitting(true);
    try {
      const { error } = await bitwarden.deleteItem(item.id);
      if (error) throw error;

      toast.style = Toast.Style.Success;
      toast.title = "Item moved to trash";
      toast.message = item.name;
      await loadItems({ suppressErrorToast: true });
      pop();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to move item to trash";
      toast.message = getDisplayableErrorMessage(error) ?? PERMISSION_HINT;
    } finally {
      setIsSubmitting(false);
    }
  }

  async function generatePassword() {
    if (secretValues[PASSWORD_ID]) {
      const hasConfirmed = await confirmAlert({
        title: "Replace the current password?",
        message: "The new password is only stored when you save the item.",
        icon: Icon.Key,
        primaryAction: { title: "Replace", style: Alert.ActionStyle.Destructive },
      });
      if (!hasConfirmed) return;
    }
    const toast = await showToast({ title: "Generating password...", style: Toast.Style.Animated });
    try {
      const generated = await bitwarden.generatePassword(await getPasswordGeneratorOptions());
      secrets.onChange(PASSWORD_ID, generated);
      await Clipboard.copy(generated, { concealed: true });
      toast.style = Toast.Style.Success;
      toast.title = "Password generated and copied";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to generate password";
    }
  }

  return (
    <Form
      navigationTitle={`Edit ${item.name}`}
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Item" icon={Icon.SaveDocument} onSubmit={onSubmit} />
          <Action
            title={isShown ? "Hide Secrets" : "Show Secrets"}
            icon={isShown ? Icon.EyeDisabled : Icon.Eye}
            onAction={() => setIsShown((previous) => !previous)}
            shortcut={TOGGLE_SECRETS_SHORTCUT}
          />
          {isLogin && (
            <Action
              title="Generate Password"
              icon={Icon.Key}
              onAction={generatePassword}
              shortcut={GENERATE_PASSWORD_SHORTCUT}
            />
          )}
          <ActionPanel.Section>
            <Action
              title="Move to Trash"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={moveToTrash}
              shortcut={Keyboard.Shortcut.Common.Remove}
            />
          </ActionPanel.Section>
          <DebuggingBugReportingActionSection />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        defaultValue={String(defaults.name)}
        error={nameError}
        onChange={() => setNameError(undefined)}
      />
      <Form.Dropdown id="folderId" title="Folder" defaultValue={String(defaults.folderId)}>
        {folders.map((folder) => (
          <Form.Dropdown.Item
            key={folder.id ?? FOLDER_OPTIONS.NO_FOLDER}
            value={folder.id ?? FOLDER_OPTIONS.NO_FOLDER}
            title={folder.name}
            icon={Icon.Folder}
          />
        ))}
      </Form.Dropdown>
      {editable && (
        <SpecFields
          fields={editable.fields}
          toId={(key) => sectionFieldId(editable.section, key)}
          defaults={defaults}
          secrets={secrets}
        />
      )}
      {isLogin && (
        <Form.TextArea
          id={URIS_ID}
          title="Website URIs"
          info="One URI per line"
          defaultValue={String(defaults[URIS_ID])}
        />
      )}
      {item.type === ItemType.SSH_KEY && (
        <Form.Description title="SSH Key" text="Key material can't be edited here; edit it in Bitwarden" />
      )}
      <Form.TextArea id="notes" title="Notes" defaultValue={String(defaults.notes)} />
      <Form.Checkbox id="favorite" title="Options" label="Favorite" defaultValue={defaults.favorite === true} />
      <Form.Checkbox id="reprompt" label="Master password re-prompt" defaultValue={defaults.reprompt === true} />
      <CustomFields fields={item.fields ?? []} defaults={defaults} secrets={secrets} />
    </Form>
  );
}

export default EditItemForm;
