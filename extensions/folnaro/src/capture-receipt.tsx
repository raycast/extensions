import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  PopToRootType,
  Toast,
  getSelectedFinderItems,
  showHUD,
  showToast,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { FolnaroApi } from "./lib/folnaro";
import { isoDay, parseAmountInput } from "./lib/format";
import { LoadErrorView, LockedView } from "./lib/load-error";
import { t, type StringKey } from "./lib/text";
import { openFolnaro, showError, useFolnaro } from "./lib/raycast";
import { EXPENSE_CATEGORIES, guessDate, guessVendor, isReceiptFile, receiptFileProblem } from "./lib/receipt";

interface FormValues {
  files: string[];
  vendor: string;
  amount: string;
  date: Date | null;
  category: string;
  note: string;
}

async function selectedReceipt(): Promise<string | undefined> {
  try {
    const items = await getSelectedFinderItems();
    return items.map((item) => item.path).find(isReceiptFile);
  } catch {
    // Finder is not frontmost or nothing is selected; the file picker covers that.
    return undefined;
  }
}

export default function CaptureReceipt() {
  const api = useFolnaro();
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const [allowed, path] = await Promise.all([api.allowedTools(), selectedReceipt()]);
      return { canCapture: allowed.has("expenses_create") && allowed.has("expenses_add_receipt_file"), path };
    },
    [],
    // The view itself says what went wrong (LoadErrorView), so there is no toast.
    { onError: () => undefined },
  );

  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder={t("error.placeholder")}>
        <LoadErrorView api={api} error={error} onRetry={revalidate} />
      </List>
    );
  }

  if (data && !data.canCapture) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder={t("error.placeholder")}>
        <LockedView
          title={t("receipt.locked.title")}
          description={t("receipt.locked.description")}
          onRetry={revalidate}
        />
      </List>
    );
  }

  // The form appears once the Finder selection is known, so its defaults can come from the file.
  if (!data) return <Form isLoading={isLoading} />;
  return <ReceiptForm api={api} path={data.path} />;
}

function ReceiptForm({ api, path }: { api: FolnaroApi; path?: string }) {
  const { handleSubmit, itemProps } = useForm<FormValues>({
    initialValues: {
      files: path ? [path] : [],
      vendor: path ? guessVendor(path) : "",
      amount: "",
      date: (path && guessDate(path)) || new Date(),
      category: "",
      note: "",
    },
    validation: {
      files: (value) => {
        const problem = receiptFileProblem(value?.[0]);
        return problem && t(problem);
      },
      vendor: (value) => (value?.trim() ? undefined : t("receipt.validation.vendor")),
      amount: (value) => (parseAmountInput(value ?? "") ? undefined : t("receipt.validation.amount")),
    },
    onSubmit: submit,
  });

  async function submit(values: FormValues) {
    const file = values.files[0];
    const amount = parseAmountInput(values.amount);
    if (!file || !amount) return;

    const toast = await showToast({ style: Toast.Style.Animated, title: t("receipt.saving") });
    try {
      const expense = await api.captureReceipt(
        {
          vendor: values.vendor.trim(),
          gross_amount: amount,
          date: values.date ? isoDay(values.date) : undefined,
          category: values.category || undefined,
          note: values.note?.trim() || undefined,
        },
        { name: basename(file), bytes: readFileSync(file) },
      );
      await toast.hide();
      await showHUD(t("receipt.saved", { vendor: expense.vendor }), { popToRootType: PopToRootType.Immediate });
    } catch (error) {
      await toast.hide();
      await showError(error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title={t("receipt.submit")} icon={Icon.Tray} onSubmit={handleSubmit} />
          <Action title={t("action.openInFolnaro")} icon={Icon.AppWindow} onAction={() => openFolnaro()} />
        </ActionPanel>
      }
    >
      <Form.Description text={path ? t("receipt.info") : t("receipt.noSelection")} />
      <Form.FilePicker
        {...itemProps.files}
        title={t("receipt.file")}
        allowMultipleSelection={false}
        canChooseDirectories={false}
      />
      <Form.TextField {...itemProps.vendor} title={t("receipt.vendor")} placeholder={t("receipt.vendorPlaceholder")} />
      <Form.TextField {...itemProps.amount} title={t("receipt.amount")} placeholder={t("receipt.amountPlaceholder")} />
      <Form.DatePicker {...itemProps.date} title={t("receipt.date")} type={Form.DatePicker.Type.Date} />
      <Form.Dropdown {...itemProps.category} title={t("receipt.category")}>
        <Form.Dropdown.Item value="" title={t("receipt.categoryLater")} />
        {EXPENSE_CATEGORIES.map((category) => (
          <Form.Dropdown.Item key={category} value={category} title={t(`category.${category}` as StringKey)} />
        ))}
      </Form.Dropdown>
      <Form.TextField {...itemProps.note} title={t("receipt.note")} placeholder={t("receipt.notePlaceholder")} />
    </Form>
  );
}
