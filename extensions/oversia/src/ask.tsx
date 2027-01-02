import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm, withAccessToken } from "@raycast/utils";
import { useRef, useState } from "react";
import { api, Ask, money, oversia } from "./oversia";

type Values = { what: string; amount: string; currency: string; merchant: string; kind: string };

function Result({ ask }: { ask: Ask }) {
  const head =
    ask.answer === "go_ahead"
      ? "## ✅ Go ahead\nThis is inside your rules."
      : ask.answer === "no"
        ? "## ⛔ No\nThis was turned down."
        : "## ⏳ Waiting for a yes or no\nOversia has asked you on your phone. Nothing happens until you answer.";
  const lines = [
    head,
    "",
    `**${ask.what ?? ""}**`,
    "",
    money(ask) ? `Amount: ${money(ask)}` : "",
    "",
    ...(ask.reasons ?? []).map((r) => `- ${r}`),
  ];
  return (
    <Detail
      markdown={lines.filter((l) => l !== undefined).join("\n")}
      actions={
        <ActionPanel>
          {ask.answer_url && ask.answer === "wait" && (
            <Action.OpenInBrowser title="Answer in Oversia" url={ask.answer_url} />
          )}
          {ask.receipt_url && <Action.OpenInBrowser title="Open Receipt" url={ask.receipt_url} />}
          <Action.CopyToClipboard title="Copy Ask ID" content={ask.id} />
        </ActionPanel>
      }
    />
  );
}

function AskForm() {
  const { push } = useNavigation();
  const sending = useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(v) {
      // A second press while the first is on its way must not ask twice.
      if (sending.current) return;
      sending.current = true;
      setIsLoading(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Checking with Oversia" });
      try {
        const ask = await api<Ask>("/v1/asks", {
          method: "POST",
          body: {
            what: v.what.trim(),
            description: v.what.trim(),
            amount: v.amount ? Number(v.amount) : 0,
            currency: v.currency ? v.currency.toUpperCase() : undefined,
            merchant: v.merchant || "Not given",
            kind: v.kind,
            system: "raycast",
          },
        });
        toast.style = Toast.Style.Success;
        toast.title = ask.answer === "go_ahead" ? "Go ahead" : ask.answer === "no" ? "No" : "Asked you on your phone";
        push(<Result ask={ask} />);
      } catch (e) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't ask";
        toast.message = (e as Error).message;
      } finally {
        sending.current = false;
        setIsLoading(false);
      }
    },
    validation: {
      what: FormValidation.Required,
      amount: (v) => (v && !(Number(v) >= 0) ? "Use a number, e.g. 49.90" : undefined),
      currency: (v) => (v && !/^[A-Za-z]{3}$/.test(v) ? "Three letters, e.g. EUR" : undefined),
    },
    initialValues: { kind: "purchase" },
  });
  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Ask Oversia" icon={Icon.QuestionMarkCircle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Oversia checks this against your rules. If it looks unusual, it asks you on your phone first." />
      <Form.TextField title="What Is About to Happen" placeholder="Pay invoice INV-204" {...itemProps.what} />
      <Form.TextField title="Amount" placeholder="0" {...itemProps.amount} />
      <Form.TextField title="Currency" placeholder="EUR" {...itemProps.currency} />
      <Form.TextField title="Who Gets It" placeholder="Shop, supplier or service" {...itemProps.merchant} />
      <Form.Dropdown title="Kind" {...itemProps.kind}>
        <Form.Dropdown.Item value="purchase" title="Purchase or booking" />
        <Form.Dropdown.Item value="renewing" title="Subscription or renewal" />
        <Form.Dropdown.Item value="payment" title="Payment" />
        <Form.Dropdown.Item value="credit" title="Loan, finance or pay later" />
        <Form.Dropdown.Item value="message" title="Message or post" />
        <Form.Dropdown.Item value="other" title="Other" />
      </Form.Dropdown>
    </Form>
  );
}

export default withAccessToken(oversia)(AskForm);
