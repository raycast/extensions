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
import { showFailureToast, usePromise } from "@raycast/utils";
import axios from "axios";
import { useEffect, useRef, useState } from "react";
import { address, Contact, createContact, deleteContact, listContacts, setContactBlocked } from "./api/contacts";
import { AliasResponse } from "./models/alias";

function CreateContact({ alias, refresh }: { alias: AliasResponse; refresh: () => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);
  const submitting = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function submit({ email }: { email: string }) {
    if (submitting.current) return;
    if (!/^[^\s@]+@[^\s@]+$/.test(email.trim())) {
      setError("Enter a valid email address");
      return;
    }
    submitting.current = true;
    setSaving(true);
    let contact;
    try {
      contact = await createContact(alias.id, email.trim());
    } catch (err) {
      if (!mounted.current) return;
      submitting.current = false;
      setSaving(false);
      const upgrade = axios.isAxiosError(err) && err.response?.status === 403;
      await showFailureToast(err, {
        title: "Could not create contact",
        message: upgrade
          ? "A paid plan is required to create reverse aliases"
          : "Check the address and your SimpleLogin connection.",
      });
      return;
    }
    refresh();
    if (!mounted.current) return;
    try {
      await Clipboard.copy(address(contact));
    } catch (error) {
      if (!mounted.current) return;
      pop();
      await showFailureToast(error, {
        title: "Contact saved, but copying failed",
        message: "Copy the reverse alias from List Contacts.",
      });
      return;
    }
    if (!mounted.current) return;
    pop();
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
    onError: (error) => void showFailureToast(error, { title: "Could not load contacts" }),
  });
  const [busy, setBusy] = useState(false);
  const changing = useRef(false);
  async function change(contact: Contact, remove: boolean) {
    if (changing.current || isLoading) return;
    changing.current = true;
    let confirmed = false;
    try {
      const title = remove ? "Delete Contact" : contact.block_forward ? "Unblock Contact" : "Block Contact";
      if (
        !(await confirmAlert({
          title: title + "?",
          message: contact.contact + " → " + alias.email,
          primaryAction: { title, style: remove ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default },
        }))
      )
        return;
      confirmed = true;
      setBusy(true);
      if (remove) {
        await deleteContact(contact.id);
        await showToast(Toast.Style.Success, "Contact deleted");
      } else {
        const blocked = !contact.block_forward;
        await setContactBlocked(alias.id, contact.id, blocked);
        await showToast(Toast.Style.Success, blocked ? "Contact blocked" : "Contact unblocked");
      }
    } catch (error) {
      await showFailureToast(error, { title: "Could not update contact" });
    } finally {
      if (confirmed) revalidate();
      setBusy(false);
      changing.current = false;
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
        description={error?.message}
        actions={
          <ActionPanel>
            {error ? <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => revalidate()} /> : actions}
          </ActionPanel>
        }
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
              <Action.CopyToClipboard title="Copy Reverse Alias" icon={Icon.CopyClipboard} content={address(contact)} />
              {actions}
              <Action
                title={contact.block_forward ? "Unblock Contact" : "Block Contact"}
                icon={contact.block_forward ? Icon.CheckCircle : Icon.XMarkCircle}
                onAction={() => change(contact, false)}
              />
              <Action
                title="Delete Contact"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => change(contact, true)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
