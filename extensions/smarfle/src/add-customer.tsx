import { Action, ActionPanel, Form, Icon, open, popToRoot, showToast, Toast } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { APP, Customer, apiPost, customerName } from "./lib/smarfle";

type Values = {
  firstName: string;
  lastName: string;
  company: string;
  phone: string;
  email: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  notes: string;
};

export default function Command() {
  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(v) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Adding the customer" });
      const body: Record<string, string> = { first_name: v.firstName.trim() };
      const optional: [keyof Values, string][] = [
        ["lastName", "last_name"],
        ["company", "company_name"],
        ["phone", "phone"],
        ["email", "email"],
        ["street", "address_street"],
        ["city", "address_city"],
        ["state", "address_state"],
        ["zip", "address_zip"],
        ["notes", "notes"],
      ];
      for (const [field, key] of optional) if (v[field].trim()) body[key] = v[field].trim();
      try {
        const c = await apiPost<Customer>("/customers", body);
        toast.style = Toast.Style.Success;
        toast.title = `Added ${customerName(c)}`;
        toast.primaryAction = { title: "Open in Smarfle", onAction: () => open(`${APP}/clients/${c.id}`) };
        await popToRoot();
      } catch (e) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not add the customer";
        toast.message = e instanceof Error ? e.message : String(e);
      }
    },
    validation: {
      firstName: FormValidation.Required,
      email: (value) => (value && !/^\S+@\S+\.\S+$/.test(value) ? "Enter a valid email" : undefined),
    },
    initialValues: {
      firstName: "",
      lastName: "",
      company: "",
      phone: "",
      email: "",
      street: "",
      city: "",
      state: "",
      zip: "",
      notes: "",
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Customer" icon={Icon.AddPerson} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.firstName} title="First Name" placeholder="Jane" />
      <Form.TextField {...itemProps.lastName} title="Last Name" placeholder="Miller" />
      <Form.TextField {...itemProps.company} title="Company" placeholder="Optional" />
      <Form.TextField {...itemProps.phone} title="Phone" placeholder="(407) 555-0142" />
      <Form.TextField {...itemProps.email} title="Email" placeholder="name@example.com" />
      <Form.Separator />
      <Form.TextField {...itemProps.street} title="Street" placeholder="88 Lake Shore Dr" />
      <Form.TextField {...itemProps.city} title="City" placeholder="Orlando" />
      <Form.TextField {...itemProps.state} title="State" placeholder="FL" />
      <Form.TextField {...itemProps.zip} title="ZIP" placeholder="32801" />
      <Form.TextArea {...itemProps.notes} title="Notes" placeholder="Gate code, pets, best time to call" />
      <Form.Description text="If a customer with this email already exists, Smarfle keeps the existing one and tells you. Each new customer costs $0.003 from your usage balance and needs a Read and write API key." />
    </Form>
  );
}
