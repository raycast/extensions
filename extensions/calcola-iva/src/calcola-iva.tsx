import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  LocalStorage,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { calculateVat, parseVatRate } from "./vat";

const standardRates = [22, 10, 5, 4];
const customRateOption = "custom";
const manageSavedRatesOption = "manage";
const storagePrefix = "custom-vat-rate:";

function formatRate(rate: number) {
  return `${rate.toLocaleString("it-IT")}%`;
}

async function loadSavedRates() {
  const items = await LocalStorage.allItems();
  return Object.keys(items)
    .filter((key) => key.startsWith(storagePrefix))
    .map((key) => parseVatRate(key.slice(storagePrefix.length)))
    .filter(
      (value): value is number =>
        value !== null && !standardRates.includes(value),
    );
}

function SavedRatesList({
  initialRates,
  onRemove,
}: {
  initialRates: number[];
  onRemove: (rate: number) => Promise<boolean>;
}) {
  const [rates, setRates] = useState(initialRates);

  async function removeRate(rate: number) {
    if (
      await confirmAlert({
        title: `Remove the saved ${formatRate(rate)} rate?`,
        primaryAction: {
          title: "Remove Rate",
          style: Alert.ActionStyle.Destructive,
        },
      })
    ) {
      if (await onRemove(rate)) {
        setRates((current) => current.filter((value) => value !== rate));
      }
    }
  }

  return (
    <List
      navigationTitle="Saved VAT Rates"
      searchBarPlaceholder="Search saved rates"
    >
      {rates.length === 0 && <List.EmptyView title="No Saved Rates" />}
      {rates.map((rate) => (
        <List.Item
          key={rate}
          title={formatRate(rate)}
          actions={
            <ActionPanel>
              <Action
                title="Remove Rate"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => removeRate(rate)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function CustomRateForm({
  onApply,
  onSave,
}: {
  onApply: (rate: number) => void;
  onSave: (rate: number) => void;
}) {
  const { pop } = useNavigation();
  const [isSaving, setIsSaving] = useState(false);
  const isMounted = useRef(true);
  const submitting = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const { handleSubmit, itemProps } = useForm<{
    percentage: string;
    save: boolean;
  }>({
    initialValues: { percentage: "", save: false },
    validation: {
      percentage: (value) =>
        parseVatRate(value ?? "") === null
          ? "Enter a rate from 0 to 100 with up to two decimal places."
          : undefined,
    },
    async onSubmit({ percentage, save }) {
      const rate = parseVatRate(percentage);
      if (submitting.current || rate === null) return false;

      submitting.current = true;
      if (save && !standardRates.includes(rate)) {
        setIsSaving(true);
        try {
          await LocalStorage.setItem(`${storagePrefix}${rate}`, true);
        } catch (error) {
          if (isMounted.current) {
            submitting.current = false;
            setIsSaving(false);
            await showFailureToast(error, { title: "Could Not Save VAT Rate" });
          }
          return false;
        }
        onSave(rate);
      }
      if (isMounted.current) {
        onApply(rate);
        pop();
      }
    },
  });

  return (
    <Form
      navigationTitle="Custom VAT Rate"
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Rate" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Rate (%)"
        placeholder="e.g. 8,25"
        autoFocus
        {...itemProps.percentage}
      />
      <Form.Checkbox label="Save to rate menu" {...itemProps.save} />
    </Form>
  );
}

export default function CalcolaIva() {
  const { push } = useNavigation();
  const [input, setInput] = useState("");
  const [rate, setRate] = useState(standardRates[0]);
  const [savedRates, setSavedRates] = useState<number[]>([]);
  const removing = useRef(false);

  const { isLoading } = usePromise(loadSavedRates, [], {
    onData: (storedRates) =>
      setSavedRates((current) => [...new Set([...current, ...storedRates])]),
    failureToastOptions: { title: "Could Not Load Saved VAT Rates" },
  });

  async function removeSavedRate(removed: number) {
    if (removing.current) return false;
    removing.current = true;

    try {
      await LocalStorage.removeItem(`${storagePrefix}${removed}`);
      setSavedRates((current) => current.filter((value) => value !== removed));
      setRate((current) => (current === removed ? standardRates[0] : current));
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Remove VAT Rate" });
      return false;
    } finally {
      removing.current = false;
    }
  }

  function selectRate(value: string) {
    if (value === manageSavedRatesOption) {
      if (!removing.current) {
        push(
          <SavedRatesList
            initialRates={savedRates}
            onRemove={removeSavedRate}
          />,
        );
      }
      return;
    }

    if (value !== customRateOption) {
      setRate(Number(value));
      return;
    }

    push(
      <CustomRateForm
        onApply={setRate}
        onSave={(customRate) =>
          setSavedRates((current) => [...new Set([...current, customRate])])
        }
      />,
    );
  }

  const rates = [...new Set([...standardRates, ...savedRates, rate])];
  const result = calculateVat(input, rate);
  const rows = result
    ? [
        {
          title: "Excluding VAT",
          subtitle: `VAT removed −${result.removedVat} €`,
          amount: result.net,
          icon: Icon.Minus,
        },
        {
          title: "Including VAT",
          subtitle: `VAT added +${result.addedVat} €`,
          amount: result.gross,
          icon: Icon.Plus,
        },
      ]
    : [];

  return (
    <List
      filtering={false}
      isLoading={isLoading}
      searchText={input}
      onSearchTextChange={setInput}
      searchBarPlaceholder="Enter an amount in euros"
      searchBarAccessory={
        <List.Dropdown
          tooltip="VAT Rate"
          placeholder="Search VAT rates"
          value={String(rate)}
          onChange={selectRate}
        >
          {rates.map((value) => (
            <List.Dropdown.Item
              key={value}
              title={formatRate(value)}
              value={String(value)}
            />
          ))}
          <List.Dropdown.Item title="Custom Rate…" value={customRateOption} />
          {savedRates.length > 0 && (
            <List.Dropdown.Item
              title="Manage Saved Rates…"
              value={manageSavedRatesOption}
            />
          )}
        </List.Dropdown>
      }
    >
      {result ? (
        rows.map(({ title, subtitle, amount, icon }) => (
          <List.Item
            key={title}
            icon={icon}
            title={title}
            subtitle={subtitle}
            accessories={[{ text: `${amount} €` }]}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Amount" content={amount} />
              </ActionPanel>
            }
          />
        ))
      ) : !isLoading ? (
        <List.EmptyView
          icon={Icon.Calculator}
          title={input.trim() ? "Invalid Amount" : "Enter an Amount"}
          description="For example, 100 or 1.234,56."
        />
      ) : null}
    </List>
  );
}
