import { addDays, differenceInCalendarDays, isSameDay, startOfToday } from "date-fns";
import { Fragment, useEffect, useRef, useState } from "react";

import { Action, ActionPanel, Form, Icon, LaunchType, launchCommand } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";

import { CreateClient } from "@/components/clients/CreateClient";
import { useBankAccounts } from "@/hooks/useBankAccounts";
import { useClients } from "@/hooks/useClients";
import { useProducts } from "@/hooks/useProducts";
import { useVatExemptions } from "@/hooks/useVatExemptions";
import { ClientObject } from "@/types/client";
import { InvoiceFormValues, InvoiceObject, InvoicePayload } from "@/types/invoice";
import { VatExemptionObject } from "@/types/vat_exemption";
import { currencies, invoiceKinds, paymentMethods, saleTypes, vatExchangeDateKinds } from "@/utils";
import { formatPrice } from "@/utils/formatters";
import {
  buildInvoice,
  dueDate,
  initialFormValues,
  invoiceRules,
  paymentTermOf,
  pickBankAccount,
  readPaymentTerm,
} from "@/utils/invoiceForm";
import {
  InvoiceLine,
  buildServices,
  emptyLine,
  lineErrors,
  lineFieldIds,
  lineFromProduct,
  linesFromDraft,
  linesFromServices,
  previewLine,
  productKey,
  serviceKey,
} from "@/utils/invoiceLines";
import { bankAccountLabel, clientLabel, invoiceClientLabel, withCurrentOption } from "@/utils/labels";
import { Shortcuts } from "@/utils/shortcuts";

type Props = {
  submitTitle: string;
  /** Resolves once the request has finished, whether or not it succeeded. */
  onSubmit: (invoice: InvoicePayload) => Promise<void>;
  /** The invoice to edit. Leave out to create a new one. */
  invoice?: InvoiceObject;
  /** The invoice to copy the details of a new one from. */
  template?: InvoiceObject;
  /** The client to issue a new invoice for. */
  client?: ClientObject;
  draftValues?: Form.Values;
};

// The time of a date does not count, because a date picker may report another one for the same day.
const isSameValue = (a: unknown, b: unknown) =>
  a instanceof Date && b instanceof Date ? isSameDay(a, b) : (a ?? null) === (b ?? null);

const exemptionLabel = ({ description, legal_basis_rule }: VatExemptionObject) =>
  legal_basis_rule ? `${description} (${legal_basis_rule})` : description;

export function InvoiceForm({ submitTitle, onSubmit, invoice, template, client, draftValues }: Props) {
  // Where the form starts from, whether that invoice is being changed or copied.
  const source = invoice ?? template;

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showLineErrors, setShowLineErrors] = useState(false);
  const [lines, setLines] = useState<InvoiceLine[]>(() =>
    source ? linesFromServices(source.services) : linesFromDraft(draftValues),
  );
  const sourceRefs = useRef<(Form.Dropdown | null)[]>([]);

  const { clientsData, clientsIsLoading, clientsMutate } = useClients({ loadAll: true });
  // The client passed in or just created, whom the list of clients may not have yet.
  const [knownClient, setKnownClient] = useState(client);
  const clients = knownClient ? [...clientsData, knownClient] : clientsData;
  const { productsData, productsIsLoading } = useProducts({ loadAll: true });
  const { bankAccountsData, bankAccountsIsLoading } = useBankAccounts({ loadAll: true });

  const sources = { products: productsData, services: source?.services };

  const [initialValues] = useState(() =>
    initialFormValues({ today: startOfToday(), invoice, template, client, draft: draftValues }),
  );
  // Remembered for when the user clears the date before picking another one.
  const lastInvoiceDate = useRef(initialValues.invoice_date);
  // Fields the user has decided on, which a change of the client or currency must not overwrite.
  const touched = useRef(
    new Set<string>([
      ...(template ? ["payment_method", "bank_account", "notes"] : []),
      ...(draftValues?.bank_account ? ["bank_account"] : []),
    ]),
  );

  const { handleSubmit, itemProps, setValue, setValidationError } = useForm<InvoiceFormValues>({
    async onSubmit(values) {
      if (isSubmitting) return;

      const invalidLine = lines.findIndex((line) => Object.keys(lineErrors(line, sources)).length > 0);
      if (invalidLine !== -1) {
        sourceRefs.current[invalidLine]?.focus();
        return;
      }

      setIsSubmitting(true);
      try {
        const services = buildServices(lines, { ...sources, withGrossPrice: !!invoice });
        await onSubmit(buildInvoice(values, services, { rules, invoice, template }));
      } finally {
        setIsSubmitting(false);
      }
    },
    initialValues,
    validation: {
      client_id: FormValidation.Required,
      sale_type: (value) => {
        if (rules.hasForeignClient && !value) return "Required for a client from abroad";
      },
      invoice_date: FormValidation.Required,
      sale_date: (value) => {
        if (rules.hasSaleDate && !value) return "Sale date is required";
      },
      payment_date: (value) => {
        if (invoice?.payment_date && !value) return "Due date is required";
      },
      currency: FormValidation.Required,
      vat_exchange_date_kind: (value) => {
        if (rules.hasForeignCurrency && !value) return "Required for a foreign currency";
      },
      payment_method: FormValidation.Required,
      bank_account: FormValidation.Required,
    },
  });

  /** Fills a required field in for the user. Unlike a change by the user, `setValue` alone keeps the error. */
  function fillRequired(id: "client_id" | "bank_account", value: string) {
    setValue(id, value);
    setValidationError(id, undefined);
  }

  const currency = itemProps.currency.value || "PLN";
  const bankAccount = itemProps.bank_account.value ?? "";
  const exemption = itemProps.vat_exemption_reason.value ?? "";
  const rules = invoiceRules({
    values: { currency, client_id: itemProps.client_id.value ?? "" },
    lines,
    clients,
    products: productsData,
    services: source?.services,
    invoice,
    template,
  });
  const { selectedExemptions, otherExemptions, vatExemptionsIsLoading } = useVatExemptions({
    execute: rules.hasExemptLine,
  });

  useEffect(() => {
    if (invoice || touched.current.has("bank_account")) return;

    const suggested = pickBankAccount(bankAccountsData, currency);
    if (suggested && suggested !== bankAccount) fillRequired("bank_account", suggested);
  }, [bankAccountsData, currency, bankAccount]);

  /** The props of a field, with `onChange` called only when the user changes its value. */
  function fieldProps<K extends keyof InvoiceFormValues>(id: K, onUserChange?: (value: InvoiceFormValues[K]) => void) {
    const props = itemProps[id];
    return {
      ...props,
      onChange(value: InvoiceFormValues[K]) {
        // Raycast also reports the value it was given.
        if (isSameValue(value, props.value)) return;

        touched.current.add(id);
        props.onChange?.(value);
        onUserChange?.(value);
      },
    };
  }

  /** The due date that the client's payment term, or the one on the copied invoice, gives. */
  function suggestedDueDate(client: ClientObject | undefined, clientId: string, invoiceDate: Date | null) {
    const isTemplateClient = !!template && String(template.client_id) === clientId;
    return dueDate(invoiceDate, isTemplateClient ? paymentTermOf(template) : readPaymentTerm(client?.days_to_payment));
  }

  /** Keeps the number of days to pay when the date of a new invoice changes. */
  function moveDueDate(invoiceDate: Date | null) {
    if (!invoiceDate) return;

    const previousDate = lastInvoiceDate.current;
    lastInvoiceDate.current = invoiceDate;

    const currentDueDate = itemProps.payment_date.value;
    if (invoice || !previousDate || !currentDueDate) return;
    setValue("payment_date", addDays(currentDueDate, differenceInCalendarDays(invoiceDate, previousDate)));
  }

  const findClient = (clientId: string) => clients.find((client) => String(client.id) === clientId);

  function applyClientDefaults(clientId: string, client = findClient(clientId)) {
    if (invoice) return;

    const previousId = itemProps.client_id.value ?? "";
    const previousClient = findClient(previousId);

    // A due date other than the previous client's term gives was picked by the user.
    const invoiceDate = itemProps.invoice_date.value ?? null;
    if (isSameValue(itemProps.payment_date.value, suggestedDueDate(previousClient, previousId, invoiceDate))) {
      setValue("payment_date", suggestedDueDate(client, clientId, invoiceDate));
    }
    if (!client) return;

    // A restored draft does not say who filled a field in, but the previous client's default was not the user.
    const isDefault = (field: "payment_method" | "notes", value: string) =>
      !touched.current.has(field) && (itemProps[field].value || "") === value;

    if (isDefault("payment_method", previousClient?.payment_method || "transfer")) {
      setValue("payment_method", client.payment_method || "transfer");
    }
    if (isDefault("notes", previousClient?.invoice_note ?? "")) setValue("notes", client.invoice_note ?? "");
  }

  function selectNewClient(client: ClientObject) {
    setKnownClient(client);
    // Passed on, because the state above changes only with the next render.
    applyClientDefaults(String(client.id), client);
    fillRequired("client_id", String(client.id));
  }

  /** Lets the bank account follow the currency, unless it is another one than the previous currency suggested. */
  function followCurrency() {
    if (!template && bankAccount === pickBankAccount(bankAccountsData, currency))
      touched.current.delete("bank_account");
  }

  function updateLine(index: number, change: Partial<InvoiceLine>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...change } : line)));
  }

  function changeSource(index: number, lineSource: string) {
    // Raycast also reports the value it was given, which must not reset an edited price.
    if (lineSource === lines[index].source) return;

    const product = productsData.find((product) => productKey(product) === lineSource);
    const service = source?.services.find((service) => serviceKey(service) === lineSource);
    const [restored] = service ? linesFromServices([service]) : [];
    updateLine(index, product ? lineFromProduct(product) : (restored ?? emptyLine()));
  }

  function focusLine(index: number) {
    setTimeout(() => sourceRefs.current[index]?.focus());
  }

  const bankAccountOptions = withCurrentOption(
    bankAccountsData.map((bank) => ({ value: bank.account_number, title: bankAccountLabel(bank) })),
    { value: bankAccount, title: source?.bank_name || bankAccount },
  );
  const clientId = itemProps.client_id.value ?? "";
  const currentClient = findClient(clientId);
  const currentClientLabel =
    (currentClient && clientLabel(currentClient)) ||
    (source && String(source.client_id) === clientId && invoiceClientLabel(source)) ||
    "Loading…";
  const clientOptions = withCurrentOption(
    clientsData.map((client) => ({ value: String(client.id), title: clientLabel(client) })),
    { value: clientId, title: currentClientLabel },
  );
  const productOptions = productsData.map((product) => ({ value: productKey(product), title: product.name }));

  return (
    <Form
      enableDrafts={!source && !client}
      isLoading={
        isSubmitting || productsIsLoading || clientsIsLoading || bankAccountsIsLoading || vatExemptionsIsLoading
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={submitTitle}
            icon={Icon.NewDocument}
            onSubmit={(values: InvoiceFormValues) => {
              setShowLineErrors(true);
              return handleSubmit(values);
            }}
          />
          <ActionPanel.Section>
            <Action.Push
              title="Create New Client"
              icon={Icon.AddPerson}
              target={<CreateClient forInvoice={{ mutateClients: clientsMutate, onCreated: selectNewClient }} />}
            />
            <Action
              title="Create New Product"
              icon={Icon.NewDocument}
              onAction={async () => {
                await launchCommand({ name: "create_product", type: LaunchType.UserInitiated });
              }}
            />
            <Action
              title="Add Product"
              icon={Icon.PlusCircle}
              shortcut={Shortcuts.AddLine}
              onAction={() => {
                setLines((prev) => [...prev, emptyLine()]);
                focusLine(lines.length);
              }}
            />
            {lines.length > 1 ? (
              <Action
                title="Remove Last Product"
                icon={Icon.MinusCircle}
                style={Action.Style.Destructive}
                shortcut={Shortcuts.RemoveLine}
                onAction={() => {
                  setLines((prev) => prev.slice(0, -1));
                  focusLine(lines.length - 2);
                }}
              />
            ) : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      {invoice ? null : (
        <Form.Dropdown title="Type" {...fieldProps("kind")}>
          {invoiceKinds.map((kind) => (
            <Form.Dropdown.Item key={kind.value} value={kind.value} title={kind.name} />
          ))}
        </Form.Dropdown>
      )}

      <Form.Dropdown autoFocus={!source && !client} title="Client" {...fieldProps("client_id", applyClientDefaults)}>
        {invoice ? null : <Form.Dropdown.Item value="" title="Select Client" />}
        {clientOptions.map((option) => (
          <Form.Dropdown.Item key={option.value} {...option} />
        ))}
      </Form.Dropdown>

      {rules.hasForeignClient ? (
        <Form.Dropdown title="Sale Type" {...fieldProps("sale_type")}>
          <Form.Dropdown.Item value="" title="Select Sale Type" />
          {saleTypes.map((type) => (
            <Form.Dropdown.Item key={type.value} value={type.value} title={type.name} />
          ))}
        </Form.Dropdown>
      ) : null}

      <Form.Separator />

      <Form.DatePicker
        title="Invoice Date"
        type={Form.DatePicker.Type.Date}
        {...fieldProps("invoice_date", moveDueDate)}
      />

      {rules.hasSaleDate ? (
        <Form.DatePicker title="Sale Date" type={Form.DatePicker.Type.Date} {...fieldProps("sale_date")} />
      ) : null}

      <Form.DatePicker
        title="Due Date"
        type={Form.DatePicker.Type.Date}
        info={invoice ? undefined : "Leave empty to use the payment term set in inFakt"}
        {...fieldProps("payment_date")}
      />

      <Form.Dropdown title="Currency" {...fieldProps("currency", followCurrency)}>
        {currencies.map((currency) => (
          <Form.Dropdown.Item
            key={currency.value}
            value={currency.value}
            title={`${currency.value} – ${currency.name}`}
          />
        ))}
      </Form.Dropdown>

      {rules.hasForeignCurrency ? (
        <Form.Dropdown
          title="VAT Exchange Rate"
          info="Which day's exchange rate inFakt uses to calculate VAT in PLN"
          {...fieldProps("vat_exchange_date_kind")}
        >
          <Form.Dropdown.Item value="" title="Select Exchange Rate" />
          {vatExchangeDateKinds.map((kind) => (
            <Form.Dropdown.Item key={kind.value} value={kind.value} title={kind.name} />
          ))}
        </Form.Dropdown>
      ) : null}

      <Form.Dropdown title="Payment Method" {...fieldProps("payment_method")}>
        {paymentMethods.map((method) => (
          <Form.Dropdown.Item key={method.value} value={method.value} title={method.name} />
        ))}
      </Form.Dropdown>

      <Form.Dropdown title="Bank Account" {...fieldProps("bank_account")}>
        {bankAccount ? null : <Form.Dropdown.Item value="" title="Select Bank Account" />}
        {bankAccountOptions.map((option) => (
          <Form.Dropdown.Item key={option.value} {...option} />
        ))}
      </Form.Dropdown>

      {lines.map((line, index) => {
        const ids = lineFieldIds(index);
        const errors = showLineErrors ? lineErrors(line, sources) : {};
        const totals = previewLine(line, sources);
        const service = source?.services[index];
        const options = withCurrentOption(
          service ? [{ value: serviceKey(service), title: service.name }, ...productOptions] : productOptions,
          { value: line.source, title: "Loading…" },
        );

        return (
          <Fragment key={ids.source}>
            <Form.Separator />

            <Form.Dropdown
              autoFocus={(!!source || !!client) && index === 0}
              id={ids.source}
              title={`Product ${index + 1}`}
              error={errors.source}
              ref={(ref) => {
                sourceRefs.current[index] = ref;
              }}
              value={line.source}
              onChange={(lineSource) => changeSource(index, lineSource)}
            >
              <Form.Dropdown.Item value="" title="Select Product" />
              {options.map((option) => (
                <Form.Dropdown.Item key={option.value} {...option} />
              ))}
            </Form.Dropdown>

            {line.source ? (
              <>
                <Form.TextField
                  id={ids.unitNetPrice}
                  title="Unit Net Price"
                  placeholder="99.99"
                  value={line.unitNetPrice}
                  error={errors.unitNetPrice}
                  onChange={(unitNetPrice) => updateLine(index, { unitNetPrice })}
                />

                <Form.TextField
                  id={ids.quantity}
                  title="Quantity"
                  placeholder="1"
                  value={line.quantity}
                  error={errors.quantity}
                  onChange={(quantity) => updateLine(index, { quantity })}
                />
              </>
            ) : null}

            {totals ? (
              <Form.Description
                title="Price"
                text={[
                  `Net - ${formatPrice(totals.net, currency)}`,
                  `VAT - ${formatPrice(totals.tax, currency)}`,
                  `Gross - ${formatPrice(totals.gross, currency)}`,
                ].join("\n")}
              />
            ) : null}
          </Fragment>
        );
      })}

      <Form.Separator />

      {rules.hasExemptLine ? (
        <Form.Dropdown
          title="VAT Exemption"
          info="Legal ground for the zw rate. inFakt needs it unless your account has a default one."
          {...fieldProps("vat_exemption_reason")}
        >
          <Form.Dropdown.Item value="" title="Account Default" />
          {exemption && ![...selectedExemptions, ...otherExemptions].some(({ id }) => String(id) === exemption) ? (
            <Form.Dropdown.Item value={exemption} title="Loading…" />
          ) : null}
          {[
            { title: "Selected in inFakt", exemptions: selectedExemptions },
            { title: "All", exemptions: otherExemptions },
          ].map(({ title, exemptions }) => (
            <Form.Dropdown.Section key={title} title={title}>
              {exemptions.map((exemption) => (
                <Form.Dropdown.Item key={exemption.id} value={String(exemption.id)} title={exemptionLabel(exemption)} />
              ))}
            </Form.Dropdown.Section>
          ))}
        </Form.Dropdown>
      ) : null}

      <Form.TextArea
        title="Notes"
        placeholder="Shown on the invoice"
        info="KSeF accepts up to 256 characters"
        {...fieldProps("notes")}
      />
    </Form>
  );
}
