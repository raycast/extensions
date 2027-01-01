import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import axios from "axios";
import { useState } from "react";
import { address, Contact, createContact, deleteContact, listContacts, toggleContact } from "./api/contacts";
import { AliasResponse } from "./models/alias";

function CreateContact({ alias, refresh }: { alias: AliasResponse; refresh: () => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  async function submit({ email }: { email: string }) {
    if (saving) return;
    if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address");
      return;
    }
    setSaving(true);
    let contact;
    try {
      contact = await createContact(alias.id, email.trim());
    } catch (err) {
      setSaving(false);
      const upgrade = axios.isAxiosError(err) && err.response?.status === 403;
      await showToast(
        Toast.Style.Failure,
        upgrade ? "A paid plan is required to create reverse aliases" : "Could not create contact",
      );
      return;
    }
    pop();
    refresh();
    try {
      await Clipboard.copy(address(contact));
    } catch {
      await showToast(
        Toast.Style.Failure,
        "Contact saved, but copying failed",
        "Copy the reverse alias from List Contacts.",
      );
      return;
    }
    await showToast(
      Toast.Style.Success,
      contact.existed ? "Existing reverse alias copied" : "Reverse alias created and copied",
    );
  }
  return (
    <Form
      navigationTitle="Create Contact"
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Contact and Copy Reverse Alias" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Alias" text={alias.email} />
      <Form.TextField
        id="email"
        title="Recipient"
        placeholder="name@example.com"
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

export default function Contacts({ alias }: { alias: AliasResponse }) {
  const { data, isLoading, error, revalidate } = usePromise(listContacts, [alias.id], {
    onError: () => void showToast(Toast.Style.Failure, "Could not load contacts"),
  });
  const [busy, setBusy] = useState(false);
  async function change(contact: Contact, remove: boolean) {
    if (busy || isLoading) return;
    const title = remove ? "Delete Contact" : contact.block_forward ? "Unblock Contact" : "Block Contact";
    if (
      !(await confirmAlert({
        title: title + "?",
        message: contact.contact + " → " + alias.email,
        primaryAction: { title, style: remove ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default },
      }))
    )
      return;
    setBusy(true);
    try {
      if (remove) {
        await deleteContact(contact.id);
        await showToast(Toast.Style.Success, "Contact deleted");
      } else {
        const blocked = await toggleContact(contact.id);
        await showToast(Toast.Style.Success, blocked ? "Contact blocked" : "Contact unblocked");
      }
    } catch {
      await showToast(Toast.Style.Failure, "Could not update contact");
    } finally {
      setBusy(false);
      revalidate();
    }
  }
  const actions = (
    <>
      <Action.Push
        title="Create Contact"
        icon={Icon.Plus}
        target={<CreateContact alias={alias} refresh={revalidate} />}
      />
      <Action title="Refresh Contacts" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
    </>
  );
  return (
    <List
      navigationTitle={alias.email}
      isLoading={isLoading || busy}
      searchBarPlaceholder="Search contacts and reverse aliases"
    >
      <List.EmptyView
        title={error ? "Could not load contacts" : "No Contacts Found"}
        actions={<ActionPanel>{actions}</ActionPanel>}
      />
      {data?.map((contact) => (
        <List.Item
          key={contact.id}
          title={contact.contact}
          subtitle={address(contact)}
          keywords={[address(contact)]}
          accessories={contact.block_forward ? [{ text: "Blocked" }] : []}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Reverse Alias" content={address(contact)} />
              {actions}
              <Action
                title={contact.block_forward ? "Unblock Contact" : "Block Contact"}
                onAction={() => change(contact, false)}
              />
              <Action title="Delete Contact" style={Action.Style.Destructive} onAction={() => change(contact, true)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
