import { useEffect, useState } from "react";

import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { ApiInvoice } from "@/api/invoice";
import { useClient } from "@/hooks/useClient";
import { Mutate } from "@/hooks/useEntities";
import { InvoiceObject, SendViaMailPayload } from "@/types/invoice";
import { locales, printTypes } from "@/utils";
import { withToast } from "@/utils/toast";

type Props = {
  invoice: InvoiceObject;
  mutateInvoices: Mutate;
};

export function MailInvoice({ invoice, mutateInvoices }: Props) {
  const { pop } = useNavigation();

  const [isLoading, setIsLoading] = useState<boolean>(false);

  const { clientData, clientIsLoading } = useClient(invoice.client_id);

  const { handleSubmit, itemProps, setValue } = useForm<SendViaMailPayload>({
    async onSubmit(values) {
      if (isLoading) return;

      setIsLoading(true);
      const isSent = await withToast(
        {
          loading: "Sending invoice via mail",
          success: "Successfully sent invoice 🎉",
          failure: "Failed to send invoice 😥",
        },
        () =>
          mutateInvoices(
            ApiInvoice.sendMail(invoice, {
              print_type: values.print_type,
              locale: values.locale,
              recipient: values.recipient,
              send_copy: values.send_copy,
            }),
          ),
      );
      setIsLoading(false);

      if (isSent) pop();
    },
    initialValues: {
      print_type: "original",
      locale: "pl",
      recipient: clientData?.email ?? "",
      send_copy: true,
    },
    validation: {
      print_type: (value) => {
        if (!value || (value && !value.length)) {
          return "Print type is required";
        }
      },
      locale: (value) => {
        if (!value) {
          return "Locale is required";
        }
      },
      recipient: (value) => {
        if (!value) {
          return "Recipient is required";
        }
      },
    },
  });

  // The client loads after the form has taken its initial values. Keep an address typed in the meantime.
  useEffect(() => {
    if (clientData?.email) setValue("recipient", (recipient) => recipient || (clientData.email ?? ""));
  }, [clientData?.email]);

  return (
    <Form
      isLoading={isLoading || clientIsLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Invoice Via Mail" icon={Icon.Envelope} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Print Type" {...itemProps.print_type}>
        {printTypes?.map((printType) => (
          <Form.Dropdown.Item key={printType.value} value={printType.value} title={printType.name} />
        ))}
      </Form.Dropdown>

      <Form.Dropdown title="Locale" {...itemProps.locale}>
        {locales?.map((locale) => (
          <Form.Dropdown.Item key={locale.value} value={locale.value} title={locale.name} />
        ))}
      </Form.Dropdown>

      <Form.TextField autoFocus title="Recipient" placeholder="name@example.com" {...itemProps.recipient} />

      <Form.Checkbox label="Send Copy" {...itemProps.send_copy} />
    </Form>
  );
}
