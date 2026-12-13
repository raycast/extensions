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
import { FormValidation, showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import { DebuggingBugReportingActionSection } from "~/components/actions";
import { FOLDER_OPTIONS } from "~/constants/general";
import { useBitwarden } from "~/context/bitwarden";
import { useVaultContext } from "~/context/vault";
import { Item, ItemType } from "~/types/vault";
import { getDisplayableErrorMessage } from "~/utils/errors";
import { getPasswordGeneratorOptions } from "~/utils/passwords";
import { CustomFields, FieldBinding, SpecFields } from "./EditItemFields";
import {
  applyEditItemValues,
  assertUnchangedSince,
  EditItemValues,
  getEditableSection,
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
  const { data: item } = usePromise(
    async (id: string) => {
      const { result, error } = await bitwarden.getItem(id);
      if (error) throw error;
      return result;
    },
    [itemId],
    {
      onError: async (error) => {
        await showFailureToast(error, { title: "Failed to load item" });
        pop();
      },
    }
  );

  if (!item) return <Form isLoading />;
  return <EditItemFormContent item={item} />;
}

function EditItemFormContent({ item }: { item: Item }) {
  const bitwarden = useBitwarden();
  const { folders, loadItems } = useVaultContext();
  const { pop } = useNavigation();
  const [showSecrets, setShowSecrets] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps, values, setValue } = useForm<EditItemValues>({
    initialValues: toEditItemValues(item),
    validation: { name: FormValidation.Required },
    onSubmit: saveItem,
  });

  const bind: FieldBinding = {
    showSecrets,
    text: (id) => itemProps[id] as Form.ItemProps<string>,
    checkbox: (id) => itemProps[id] as Form.ItemProps<boolean>,
  };
  const editable = getEditableSection(item.type);
  const isLogin = item.type === ItemType.LOGIN;

  async function saveItem(formValues: EditItemValues) {
    const toast = await showToast({ title: "Saving item...", style: Toast.Style.Animated });
    setIsSubmitting(true);
    try {
      const { error } = await bitwarden.editItem(item.id, (current) => {
        assertUnchangedSince(item, current);
        return applyEditItemValues(current, formValues);
      });
      if (error) throw error;

      toast.style = Toast.Style.Success;
      toast.title = "Item saved";
      toast.message = String(formValues.name);
      await loadItems();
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
      await loadItems();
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
    if (values[PASSWORD_ID]) {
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
      setValue(PASSWORD_ID, generated);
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
          <Action.SubmitForm title="Save Item" icon={Icon.SaveDocument} onSubmit={handleSubmit} />
          <Action
            title={showSecrets ? "Hide Secrets" : "Show Secrets"}
            icon={showSecrets ? Icon.EyeDisabled : Icon.Eye}
            onAction={() => setShowSecrets((previous) => !previous)}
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
      <Form.TextField {...bind.text("name")} title="Name" placeholder="GitHub, Gmail" />
      <Form.Dropdown {...bind.text("folderId")} title="Folder">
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
        <SpecFields fields={editable.fields} toId={(key) => sectionFieldId(editable.section, key)} bind={bind} />
      )}
      {isLogin && (
        <Form.TextArea
          {...bind.text(URIS_ID)}
          title="Website URIs"
          placeholder="https://example.com"
          info="One URI per line"
        />
      )}
      {item.type === ItemType.SSH_KEY && (
        <Form.Description title="SSH Key" text="Key material can't be edited here; edit it in Bitwarden" />
      )}
      <Form.TextArea {...bind.text("notes")} title="Notes" placeholder="Anything worth remembering" />
      <Form.Checkbox {...bind.checkbox("favorite")} title="Options" label="Favorite" />
      <Form.Checkbox {...bind.checkbox("reprompt")} label="Master password re-prompt" />
      <CustomFields fields={item.fields ?? []} bind={bind} />
    </Form>
  );
}

export default EditItemForm;
