import { Action, ActionPanel, Form, Toast, showToast, useNavigation } from "@raycast/api";
import { useForm, FormValidation } from "@raycast/utils";
import { useEffect } from "react";
import { markUsed } from "./lib/busy";
import { getOffices } from "./lib/offices";
import { nowIso, updateDatabase } from "./lib/store";

interface Values {
  name: string;
  userId: string;
  office: string;
}

export default function AddUser({ onAdded }: { onAdded?: () => void }) {
  useEffect(markUsed, []);
  const { pop } = useNavigation();
  const offices = getOffices();
  const { handleSubmit, itemProps, reset } = useForm<Values>({
    initialValues: { office: offices[0]?.name },
    validation: {
      name: FormValidation.Required,
      userId: (v) => (!v ? "Required" : /^\d+$/.test(v.trim()) ? undefined : "Numbers only"),
      office: FormValidation.Required,
    },
    async onSubmit({ name, userId, office }) {
      const cleanName = name.trim().normalize("NFC");
      let exists = false;
      await updateDatabase((db) => {
        const users = (db.offices[office] ??= {});
        if (users[cleanName] || Object.values(users).some((u) => u.id === userId.trim())) {
          exists = true;
          return;
        }
        users[cleanName] = {
          id: userId.trim(),
          lifecycle: "active",
          lifecycleUpdatedAt: nowIso(),
          hidden: false,
          manual: true,
        };
      });
      if (exists) {
        await showToast({ style: Toast.Style.Failure, title: `User already exists in ${office}` });
        return;
      }
      await showToast({ style: Toast.Style.Success, title: `Added ${cleanName} (${userId}) to ${office}` });
      onAdded?.();
      if (onAdded) pop();
      else reset({ name: "", userId: "", office });
    },
  });

  return (
    <Form
      navigationTitle="Add Busy User"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add User" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Adds a person to your local list. The user ID is the last number in their timeline URL." />
      <Form.TextField title="Name" placeholder="John Smith" {...itemProps.name} />
      <Form.TextField title="User ID" placeholder="12345" {...itemProps.userId} />
      <Form.Dropdown title="Office" {...itemProps.office}>
        {offices.map((o) => (
          <Form.Dropdown.Item key={o.id} title={o.name} value={o.name} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
