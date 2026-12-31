import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { formatMoney } from "./lib/format";
import { parseNumber } from "./lib/parse";
import { YieldInput, snapshotAt } from "./lib/yield";
import { YieldResult } from "./yield-result";

const MAX_YEARS = 100;

interface FormValues {
  principal: string;
  monthlyContribution: string;
  rate: string;
  compoundsPerYear: string;
  years: string;
}

/** Converts the form to a calculation, or returns `undefined` while it is incomplete or out of range. */
function toYieldInput(values: FormValues): YieldInput | undefined {
  const principal = parseNumber(values.principal, "amount");
  const monthlyContribution = values.monthlyContribution ? parseNumber(values.monthlyContribution, "amount") : 0;
  const rate = parseNumber(values.rate);
  const years = parseNumber(values.years);
  if (!principal || monthlyContribution === undefined || rate === undefined || !years || years > MAX_YEARS) {
    return undefined;
  }

  const compoundsPerYear = Number(values.compoundsPerYear);
  const input = { principal, monthlyContribution, rate: rate / 100, compoundsPerYear, years };
  return Number.isFinite(snapshotAt(input, years).balance) ? input : undefined;
}

export default function Command() {
  const { push } = useNavigation();
  const { handleSubmit, itemProps, values, setValidationError } = useForm<FormValues>({
    initialValues: { compoundsPerYear: "1" },
    validation: {
      principal: (value) => (parseNumber(value, "amount") ? undefined : "Enter an amount"),
      monthlyContribution: (value) =>
        value && parseNumber(value, "amount") === undefined ? "Enter an amount" : undefined,
      rate: (value) => (parseNumber(value) === undefined ? "Enter a percentage" : undefined),
      years: (value) => {
        const years = parseNumber(value);
        if (!years) return "Enter a number of years";
        if (years > MAX_YEARS) return `Maximum is ${MAX_YEARS} years`;
      },
    },
    onSubmit: (submitted) => {
      const input = toYieldInput(submitted);
      if (input) push(<YieldResult input={input} />);
      else setValidationError("rate", "Too high for this duration");
    },
  });

  const input = toYieldInput(values);
  const result = input && snapshotAt(input, input.years);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Show Growth" icon={Icon.LineChart} onSubmit={handleSubmit} />
          {result && <Action.CopyToClipboard title="Copy Balance" content={result.balance.toFixed(2)} />}
          {result && <Action.CopyToClipboard title="Copy Interest" content={result.interest.toFixed(2)} />}
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.principal} title="Deposit" placeholder="10,000" />
      <Form.TextField {...itemProps.monthlyContribution} title="Monthly" placeholder="Optional" />
      <Form.TextField {...itemProps.rate} title="Rate (%)" placeholder="5" />
      <Form.Dropdown {...itemProps.compoundsPerYear} title="Type">
        <Form.Dropdown.Item value="1" title="APY" />
        <Form.Dropdown.Item value="365" title="APR, Compounded Daily" />
        <Form.Dropdown.Item value="12" title="APR, Compounded Monthly" />
        <Form.Dropdown.Item value="4" title="APR, Compounded Quarterly" />
        <Form.Dropdown.Item value="2" title="APR, Compounded Semiannually" />
        <Form.Dropdown.Item value="0" title="APR, Simple Interest" />
      </Form.Dropdown>
      <Form.TextField {...itemProps.years} title="Years" placeholder="10" />
      <Form.Description
        title="Balance"
        text={result ? `${formatMoney(result.balance)}  (+${formatMoney(result.interest)})` : "–"}
      />
    </Form>
  );
}
