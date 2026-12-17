import { Form, ActionPanel, Action, showToast, Toast, getPreferenceValues, open } from "@raycast/api";
import { useEffect, useState } from "react";
import { authorizedWithFreeAgent } from "./oauth";
import { Contact, Preferences, InvoiceFormValues } from "./types";
import { fetchContacts, createInvoice } from "./services/freeagent";
import { getContactDisplayName, getInvoiceUrl } from "./utils/formatting";
import { buildInvoicePayload } from "./utils/invoice";
import { useFreeAgent } from "./hooks/useFreeAgent";

const CreateNewInvoice = function Command() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [hasLoadedContacts, setHasLoadedContacts] = useState(false);
  const [isLoadingContacts, setIsLoadingContacts] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [defaultDate] = useState(() => new Date());
  const { isLoading, isAuthenticated, accessToken, companyInfo, handleError } = useFreeAgent();
  const preferences = getPreferenceValues<Preferences>();
  const defaultPaymentTerms = preferences.default_payment_terms_in_days?.trim() || "30";

  useEffect(() => {
    if (isLoading) {
      return;
    }

    if (!isAuthenticated || !accessToken) {
      setIsLoadingContacts(false);
      return;
    }

    let cancelled = false;

    async function loadContacts(token: string) {
      setIsLoadingContacts(true);
      setHasLoadedContacts(false);
      try {
        const contactList = await fetchContacts(token, "active");
        if (!cancelled) {
          setContacts(contactList);
          setHasLoadedContacts(true);
        }
      } catch (error) {
        if (!cancelled) {
          handleError(error, "Failed to fetch contacts");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingContacts(false);
        }
      }
    }

    loadContacts(accessToken);

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, accessToken, isLoading]);

  async function handleSubmit(values: InvoiceFormValues) {
    if (isSubmitting) return;
    if (!accessToken) {
      handleError(new Error("No access token available"), "Failed to create invoice");
      return;
    }

    let invoiceData;
    try {
      invoiceData = buildInvoicePayload(values);
    } catch (error) {
      handleError(error, "Failed to create invoice");
      return;
    }

    setIsSubmitting(true);
    try {
      const createdInvoice = await createInvoice(accessToken, invoiceData);

      await showToast({
        style: Toast.Style.Success,
        title: "Invoice created successfully",
        ...(companyInfo
          ? {
              primaryAction: {
                title: "Open in FreeAgent",
                onAction: async () => {
                  await open(getInvoiceUrl(createdInvoice, companyInfo));
                },
              },
            }
          : {}),
      });
    } catch (error) {
      handleError(error, "Failed to create invoice");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return <Form isLoading={true} />;
  }

  return (
    <Form
      isLoading={isLoading || isLoadingContacts || isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm onSubmit={handleSubmit} title="Create Invoice" />
        </ActionPanel>
      }
    >
      <Form.Description text="Create a new invoice in FreeAgent" />

      {hasLoadedContacts && !isLoadingContacts && contacts.length === 0 && (
        <Form.Description text="No active contacts found in FreeAgent. Add a contact in FreeAgent before creating an invoice." />
      )}

      <Form.Dropdown id="contact" title="Contact" placeholder="Select a contact">
        {contacts.map((contact) => (
          <Form.Dropdown.Item key={contact.url} value={contact.url} title={getContactDisplayName(contact)} />
        ))}
      </Form.Dropdown>

      <Form.DatePicker id="dated_on" title="Invoice Date" defaultValue={defaultDate} />
      <Form.TextField
        id="payment_terms_in_days"
        title="Payment Terms in Days"
        defaultValue={defaultPaymentTerms}
        info="Whole number of days (use 0 for Due on Receipt)."
      />

      <Form.Checkbox
        id="send_new_invoice_emails"
        title="Send New Invoice Emails"
        label="Send email notifications to the contact"
        defaultValue={false}
        info="Requires a New Invoice email template configured in FreeAgent. Newly created invoices have no line items yet."
      />

      <Form.TextField id="reference" title="Reference" placeholder="Optional - Leave blank to use next in sequence" />
    </Form>
  );
};

export default authorizedWithFreeAgent(CreateNewInvoice);
