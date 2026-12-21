import { Action, ActionPanel, Alert, Form, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { GradesError, isEmail } from "./lib/api";
import { client, useBusinesses } from "./lib/business";
import { businessLabel } from "./lib/format";
import { PreferencesAction } from "./components/BusinessActions";

interface Values {
  business: string;
  name: string;
  email: string;
  reference: string;
}

export default function Command() {
  const { businesses, business, isLoading, error, setBusiness } = useBusinesses();
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);

  const { handleSubmit, itemProps, setValue, values, reset } = useForm<Values>({
    initialValues: { business: "", name: "", email: "", reference: "" },
    validation: {
      business: (value) => (value ? undefined : "Choose a business"),
      email: (value) => (value && isEmail(value) ? undefined : "Enter the customer's email address"),
      reference: (value) => ((value ?? "").trim().length > 100 ? "At most 100 characters" : undefined),
    },
    onSubmit: async (form) => {
      if (sendingRef.current) {
        return;
      }
      const chosen = businesses.find((item) => item.uuid === form.business);
      if (!chosen) {
        return;
      }
      const email = form.email.trim();
      const confirmed = await confirmAlert({
        title: "Send Review Request?",
        message: `Grades.com emails ${email} one review request from ${businessLabel(chosen)}, using the business's review request campaign.`,
        icon: Icon.Envelope,
        primaryAction: { title: "Send", style: Alert.ActionStyle.Default },
      });
      if (!confirmed) {
        return;
      }
      sendingRef.current = true;
      setSending(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending review request" });
      try {
        const result = await client().sendReviewRequest(chosen.uuid, {
          email,
          name: form.name,
          reference: form.reference,
        });
        await setBusiness(chosen.uuid);
        toast.style = Toast.Style.Success;
        toast.title = result.existing ? "Already Requested" : "Review Request Sent";
        toast.message = result.existing
          ? "A request with this reference was sent before, so no new email went out."
          : (result.note ?? `Grades.com emails ${email}.`);
        reset({ business: chosen.uuid, name: "", email: "", reference: "" });
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not send the review request";
        toast.message = err instanceof GradesError ? err.message : "Something went wrong. Please try again.";
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
  });

  // Preselect the business chosen last, once both the list and the remembered choice are loaded.
  useEffect(() => {
    if (!isLoading && business && values.business === "") {
      setValue("business", business.uuid);
    }
  }, [business?.uuid, isLoading]);

  return (
    <Form
      isLoading={isLoading || sending}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Review Request" icon={Icon.Envelope} onSubmit={handleSubmit} />
          <PreferencesAction />
        </ActionPanel>
      }
    >
      {error ? <Form.Description title="Error" text={error.message} /> : null}
      {!isLoading && !error && businesses.length === 0 ? (
        <Form.Description
          title="No Businesses"
          text="Your API key does not reach any business. Add or claim your business at my.grades.com."
        />
      ) : null}
      <Form.Dropdown title="Business" {...itemProps.business}>
        {businesses.map((item) => (
          <Form.Dropdown.Item key={item.uuid} value={item.uuid} title={businessLabel(item)} />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Customer Name" placeholder="Jane Smith" info="Used in the greeting." {...itemProps.name} />
      <Form.TextField title="Customer Email" placeholder="jane@example.com" {...itemProps.email} />
      <Form.TextField
        title="Reference"
        placeholder="Order or job number (optional)"
        info="The same reference never sends a second request."
        {...itemProps.reference}
      />
      <Form.Separator />
      <Form.Description text="Sends one email now, with the campaign set up in Grades.com. Ask every customer the same way: do not pick only happy customers, and do not offer anything in return for a review." />
    </Form>
  );
}
