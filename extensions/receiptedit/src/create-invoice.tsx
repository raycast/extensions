import {
  Action,
  ActionPanel,
  Cache,
  Form,
  Icon,
  Toast,
  getPreferenceValues,
  open,
  openCommandPreferences,
  showInFinder,
  showToast,
} from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { ApiError, DOCS_URL, KEY_URL, createInvoice } from "./api";
import {
  CURRENCIES,
  DOCUMENT_TYPES,
  FormValues,
  LANGUAGES,
  buildBody,
  isoDate,
  parseItems,
  parseNumber,
  text,
} from "./invoice";

const cache = new Cache();
const REMEMBERED = [
  "layout",
  "language",
  "sellerName",
  "sellerAddress",
  "sellerEmail",
  "currency",
  "paymentDetails",
] as const;
type Remembered = Pick<FormValues, (typeof REMEMBERED)[number]>;

function rememberedValues(): Partial<Remembered> {
  try {
    return JSON.parse(cache.get("business") || "{}") as Partial<Remembered>;
  } catch {
    return {};
  }
}

function remember(values: FormValues) {
  const kept: Partial<Remembered> = {};
  for (const key of REMEMBERED) kept[key] = values[key];
  cache.set("business", JSON.stringify(kept));
}

/** A free path in the folder. The name always ends in .pdf, whatever name the server suggests. */
function freePath(folder: string, fileName: string): string {
  const safe = fileName.replace(/[^\w .()-]+/g, "-").trim();
  const dot = safe.lastIndexOf(".");
  const base = (dot > 0 ? safe.slice(0, dot) : safe).replace(/^\.+/, "") || "document";
  let candidate = join(folder, `${base}.pdf`);
  for (let n = 2; existsSync(candidate); n += 1) candidate = join(folder, `${base} (${n}).pdf`);
  return candidate;
}

/** True only when the reply really is a PDF: a PDF content type and the %PDF- signature. */
function isPdf(data: Buffer, contentType: string): boolean {
  return /application\/pdf/i.test(contentType) && data.subarray(0, 5).toString("latin1") === "%PDF-";
}

export default function Command() {
  const { apiKey } = getPreferenceValues<Preferences.CreateInvoice>();

  const { handleSubmit, itemProps } = useForm<FormValues>({
    initialValues: {
      date: new Date(),
      documentType: "invoice",
      layout: "classic",
      language: "en",
      currency: "USD",
      ...rememberedValues(),
    },
    validation: {
      sellerName: FormValidation.Required,
      items: (value) => {
        try {
          parseItems(value || "");
        } catch (error) {
          return error instanceof Error ? error.message : String(error);
        }
      },
      taxRate: (value) => {
        if (!value || !value.trim()) return;
        const rate = parseNumber(value);
        if (!Number.isFinite(rate) || rate < 0 || rate > 100) return "Enter a percent from 0 to 100, like 8.25.";
      },
    },
    async onSubmit(values) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Making the PDF" });
      try {
        const body = buildBody(values);
        const file = await createInvoice(apiKey, body);
        if (!isPdf(file.data, file.contentType)) {
          throw new Error("The server did not send a PDF, so nothing was saved. Please try again.");
        }
        const folder = join(homedir(), "Downloads");
        await mkdir(folder, { recursive: true });
        const fallback = `${values.documentType}-${text(values.number) || isoDate(new Date())}.pdf`;
        const path = freePath(folder, file.fileName || fallback);
        await writeFile(path, file.data);
        remember(values);
        toast.style = Toast.Style.Success;
        toast.title = "Saved to Downloads";
        toast.message =
          file.remainingMonth !== undefined ? `${file.remainingMonth} free documents left this month` : undefined;
        toast.primaryAction = { title: "Open PDF", onAction: () => open(path) };
        toast.secondaryAction = { title: "Show in Finder", onAction: () => showInFinder(path) };
      } catch (error) {
        toast.style = Toast.Style.Failure;
        if (error instanceof ApiError) {
          toast.title =
            error.status === 401 || error.status === 403 ? "API key not accepted" : "Could not make the PDF";
          toast.message = error.field ? `${error.field}: ${error.message}` : error.message;
          if (error.status === 401 || error.status === 403) {
            toast.primaryAction = { title: "Open Command Preferences", onAction: () => openCommandPreferences() };
          }
        } else {
          toast.title = "Could not make the PDF";
          toast.message = error instanceof Error ? error.message : String(error);
        }
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create PDF" icon={Icon.Document} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Get Free API Key" url={KEY_URL} />
          <Action.OpenInBrowser title="Open API Docs" url={DOCS_URL} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Document" {...itemProps.documentType}>
        {DOCUMENT_TYPES.map((type) => (
          <Form.Dropdown.Item key={type.value} value={type.value} title={type.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Layout" {...itemProps.layout}>
        <Form.Dropdown.Item value="classic" title="Classic" />
        <Form.Dropdown.Item value="modern" title="Modern" />
      </Form.Dropdown>
      <Form.Dropdown title="Language" {...itemProps.language}>
        {LANGUAGES.map((language) => (
          <Form.Dropdown.Item key={language.value} value={language.value} title={language.title} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.TextField title="Your Business" placeholder="Northwind Studio" {...itemProps.sellerName} />
      <Form.TextArea
        title="Your Address"
        placeholder={"12 Harbor Road\nPortland, OR 97201"}
        {...itemProps.sellerAddress}
      />
      <Form.TextField title="Your Email" placeholder="billing@example.com" {...itemProps.sellerEmail} />
      <Form.Separator />
      <Form.TextField title="Client" placeholder="Contoso Ltd" {...itemProps.buyerName} />
      <Form.TextArea
        title="Client Address"
        placeholder={"400 Market Street\nDenver, CO 80202"}
        {...itemProps.buyerAddress}
      />
      <Form.Separator />
      <Form.TextField title="Number" placeholder="INV-1001" {...itemProps.number} />
      <Form.DatePicker title="Date" type={Form.DatePicker.Type.Date} {...itemProps.date} />
      <Form.DatePicker
        title="Due or Valid Until"
        type={Form.DatePicker.Type.Date}
        info="Due date for invoices, delivery date for purchase orders, valid until date for quotes and estimates."
        {...itemProps.dueDate}
      />
      <Form.TextArea
        title="Items"
        placeholder={"Logo design | 1 | 450\nWebsite pages | 6 | 120\nHosting setup | 75"}
        info='One item per line: "Description | quantity | unit price", or "Description | price" for one unit. Prices can use a decimal point or comma, like 12.50 or 12,50.'
        {...itemProps.items}
      />
      <Form.TextField title="Tax Rate (%)" placeholder="8.25" {...itemProps.taxRate} />
      <Form.Dropdown title="Currency" {...itemProps.currency}>
        {CURRENCIES.map((code) => (
          <Form.Dropdown.Item key={code} value={code} title={code} />
        ))}
      </Form.Dropdown>
      <Form.TextArea title="Notes" placeholder="Thank you for your business." {...itemProps.notes} />
      <Form.TextArea
        title="Payment Details"
        placeholder="Bank transfer to account 000123456"
        {...itemProps.paymentDetails}
      />
    </Form>
  );
}
