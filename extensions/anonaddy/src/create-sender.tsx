import { Action, ActionPanel, Clipboard, Form, PopToRootType, getSelectedText, showHUD } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";

import useAliases from "./useAliases";
import { isDeletedAlias } from "./utils";

type FormValues = {
  sender: string;
  recipient: string;
};

const isValidEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

const INTRO_TEXT =
  "Addy lets you send email from your alias: paste the generated address into the To: field of an email sent from your verified recipient, and Addy rewrites it to come from your alias.";
const PREVIEW_PLACEHOLDER = "Select a sender alias and enter a recipient to preview the send-from address.";

// Single source of truth for the address that is previewed and copied
const composeSendFrom = (sender: string, recipient: string): string | undefined => {
  if (!isValidEmail(sender) || !isValidEmail(recipient)) {
    return undefined;
  }

  const [local, domain] = sender.split("@");
  const [toUser, toDomain] = recipient.split("@");

  return `${local}+${toUser}=${toDomain}@${domain}`;
};

const CreateSender = () => {
  const aliases = useAliases();
  // No selection (or no accessibility access) is normal: fall back to an empty recipient silently
  const candidate = usePromise(() => getSelectedText().catch(() => ""));
  const recipientEdited = useRef(false);

  const { handleSubmit, itemProps, setValue, values } = useForm<FormValues>({
    initialValues: {
      sender: "",
      recipient: "",
    },
    async onSubmit(values) {
      const composed = composeSendFrom(values.sender, values.recipient);

      if (!composed) {
        return;
      }

      await Clipboard.copy(composed);

      await showHUD("Send-from address copied — paste it into the To: field", {
        popToRootType: PopToRootType.Immediate,
      });
    },
    validation: {
      sender: (value) => {
        if (!value) {
          return "Please select a sender alias";
        }

        if (!isValidEmail(value)) {
          return "Please enter a valid email address";
        }
      },
      recipient: (value) => {
        if (!value) {
          return "Please enter a recipient email";
        }

        if (!isValidEmail(value)) {
          return "Please enter a valid email address";
        }
      },
    },
  });

  // useForm seeds initialValues once, before the selected text resolves, so prefill afterwards
  useEffect(() => {
    const selected = candidate.data?.trim();

    if (selected && isValidEmail(selected) && !recipientEdited.current) {
      setValue("recipient", selected);
    }
  }, [candidate.data]);

  const isLoading = aliases.isLoading || candidate.isLoading;
  const senders = (aliases.data ?? []).filter((alias) => !isDeletedAlias(alias) && alias.active);
  const hasSenders = senders.length > 0;
  const firstSender = senders[0]?.email;
  const senderKey = senders.map((alias) => alias.email).join("\n");

  // A controlled dropdown shows its first item when the value matches none, so make the value match
  useEffect(() => {
    if (firstSender && !senders.some((alias) => alias.email === values.sender)) {
      setValue("sender", firstSender);
    }
  }, [firstSender, senderKey, values.sender]);

  const preview = composeSendFrom(values.sender, values.recipient);

  return (
    <Form
      actions={
        !isLoading &&
        hasSenders && (
          <ActionPanel>
            <Action.SubmitForm title="Copy Send-From Address" onSubmit={handleSubmit} />
          </ActionPanel>
        )
      }
      isLoading={isLoading}
    >
      {isLoading ? (
        <Form.Description text="Loading your aliases..." />
      ) : (
        <>
          <Form.Description text={INTRO_TEXT} />
          {hasSenders ? (
            <Form.Dropdown
              {...itemProps.sender}
              title="Sender Alias"
              info="Select one of your Addy aliases to send from"
            >
              {senders.map((alias) => (
                <Form.Dropdown.Item
                  key={alias.id}
                  title={alias.description ? `${alias.email} · ${alias.description}` : alias.email}
                  value={alias.email}
                  keywords={alias.description ? [alias.description, ...alias.description.split(/\s+/)] : undefined}
                />
              ))}
            </Form.Dropdown>
          ) : aliases.error && !aliases.data ? (
            <Form.Description text="Couldn't load your aliases — close this form and try again." />
          ) : (
            <Form.Description text="You don't have any active aliases yet — create one with the Create Alias command." />
          )}
          <Form.TextField
            {...itemProps.recipient}
            title="Recipient"
            placeholder="Enter recipient email address"
            info="The email address you want to send to"
            onChange={(value) => {
              recipientEdited.current = true;
              itemProps.recipient.onChange?.(value);
            }}
          />
          <Form.Description title="Preview" text={preview ?? PREVIEW_PLACEHOLDER} />
        </>
      )}
    </Form>
  );
};

export default CreateSender;
