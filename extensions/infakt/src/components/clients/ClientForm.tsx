import { useState } from "react";

import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { useCountries } from "@/hooks/useCountries";
import { ClientFormValues, ClientObject, ClientPayload } from "@/types/client";
import { clientKinds, paymentMethods } from "@/utils";
import { buildClient, clientFieldError, clientFields, initialClientValues } from "@/utils/clientForm";
import { withCurrentOption } from "@/utils/labels";

type Props = {
  submitTitle: string;
  /** Resolves once the request has finished, whether or not it succeeded. */
  onSubmit: (payload: ClientPayload) => Promise<void>;
  /** The client to edit. Leave out to create a new one. */
  client?: ClientObject;
  draftValues?: Form.Values;
  /** Opened from another view, where Raycast does not support drafts. */
  isNested?: boolean;
};

export function ClientForm({ submitTitle, onSubmit, client, draftValues, isNested }: Props) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { countriesData, countriesIsLoading } = useCountries();

  const check =
    (field: keyof ClientFormValues) =>
    (value?: string | null): string | undefined =>
      clientFieldError(field, { ...values, [field]: value ?? "" }, client);

  const { handleSubmit, itemProps, values } = useForm<ClientFormValues>({
    async onSubmit(values) {
      if (isSubmitting) return;

      setIsSubmitting(true);
      try {
        await onSubmit({ client: buildClient(values, client) });
      } finally {
        setIsSubmitting(false);
      }
    },
    initialValues: initialClientValues({ client, draft: draftValues }),
    validation: {
      company_name: check("company_name"),
      first_name: check("first_name"),
      last_name: check("last_name"),
      nip: check("nip"),
      email: check("email"),
      postal_code: check("postal_code"),
      city: check("city"),
      country: check("country"),
      days_to_payment: check("days_to_payment"),
    },
  });

  const identityFields = clientFields(values.business_activity_kind);
  const countryOptions = withCurrentOption(
    countriesData.map((country) => ({ value: country.alpha_2, title: country.english_name })),
    { value: values.country, title: values.country },
  );

  return (
    <Form
      enableDrafts={!client && !isNested}
      isLoading={isSubmitting || countriesIsLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} icon={Icon.Person} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Type" {...itemProps.business_activity_kind}>
        {client && !client.business_activity_kind ? <Form.Dropdown.Item value="" title="Not Set" /> : null}
        {clientKinds.map((kind) => (
          <Form.Dropdown.Item key={kind.value} value={kind.value} title={kind.name} />
        ))}
      </Form.Dropdown>

      {identityFields.includes("company_name") ? (
        <Form.TextField title="Company Name" placeholder="Enter name of company" {...itemProps.company_name} />
      ) : null}

      {identityFields.includes("first_name") ? (
        <Form.TextField title="First Name" placeholder="Jan" {...itemProps.first_name} />
      ) : null}

      {identityFields.includes("last_name") ? (
        <Form.TextField title="Last Name" placeholder="Kowalski" {...itemProps.last_name} />
      ) : null}

      {identityFields.includes("nip") ? (
        <Form.TextField title="Tax Number (NIP)" placeholder="1176224556" {...itemProps.nip} />
      ) : null}

      <Form.Separator />

      <Form.TextField title="Street" placeholder="Marszałkowska" {...itemProps.street} />

      <Form.TextField title="Street Number" placeholder="10" {...itemProps.street_number} />

      <Form.TextField title="Flat Number" placeholder="5" {...itemProps.flat_number} />

      <Form.TextField title="Postal Code" placeholder="00-000" {...itemProps.postal_code} />

      <Form.TextField title="City" placeholder="Warszawa" {...itemProps.city} />

      <Form.Dropdown title="Country" {...itemProps.country}>
        {values.country ? null : <Form.Dropdown.Item value="" title="Select Country" />}
        {countryOptions.map((option) => (
          <Form.Dropdown.Item key={option.value} {...option} />
        ))}
      </Form.Dropdown>

      <Form.Separator />

      <Form.TextField
        title="Email"
        placeholder="name@example.com"
        info="Suggested as the recipient when you send an invoice"
        {...itemProps.email}
      />

      <Form.TextField title="Phone Number" placeholder="600 700 800" {...itemProps.phone_number} />

      <Form.Separator />

      <Form.Description text="Filled in on new invoices for this client" />

      <Form.TextField
        title="Payment Term (Days)"
        placeholder="14"
        info="Leave empty to use the payment term set in inFakt"
        {...itemProps.days_to_payment}
      />

      <Form.Dropdown title="Payment Method" {...itemProps.payment_method}>
        <Form.Dropdown.Item value="" title="Not Set" />
        {paymentMethods.map((method) => (
          <Form.Dropdown.Item key={method.value} value={method.value} title={method.name} />
        ))}
      </Form.Dropdown>

      <Form.TextArea title="Invoice Notes" placeholder="Shown on the invoice" {...itemProps.invoice_note} />
    </Form>
  );
}
