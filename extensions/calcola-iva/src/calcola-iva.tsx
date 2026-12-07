import { Action, ActionPanel, Form, Icon, List, LocalStorage, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { calculateVat, parseVatRate } from "./vat";

const standardRates = [22, 10, 5, 4];
const customRateOption = "custom";
const storagePrefix = "custom-vat-rate:";

function CustomRateForm({ onApply, onSave }: { onApply: (rate: number) => void; onSave: (rate: number) => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const isMounted = useRef(true);
  const submitting = useRef(false);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  async function apply({ percentage, save }: { percentage: string; save: boolean }) {
    if (submitting.current) return;

    const rate = parseVatRate(percentage);
    if (rate === null) {
      setError("Inserisci un’aliquota tra 0 e 100, con al massimo due decimali.");
      return;
    }

    submitting.current = true;
    if (save && !standardRates.includes(rate)) {
      setIsSaving(true);
      try {
        await LocalStorage.setItem(`${storagePrefix}${rate}`, true);
      } catch {
        if (isMounted.current) {
          submitting.current = false;
          setIsSaving(false);
          await showToast({ style: Toast.Style.Failure, title: "Impossibile salvare l’aliquota" });
        }
        return;
      }
      onSave(rate);
    }

    if (isMounted.current) {
      onApply(rate);
      pop();
    }
  }

  return (
    <Form
      navigationTitle="Aliquota personalizzata"
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Applica Aliquota" onSubmit={apply} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="percentage"
        title="Aliquota (%)"
        placeholder="Es. 8,25"
        autoFocus
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Checkbox id="save" label="Salva tra le aliquote disponibili" defaultValue={false} />
    </Form>
  );
}

export default function CalcolaIva() {
  const { push } = useNavigation();
  const [input, setInput] = useState("");
  const [rate, setRate] = useState(standardRates[0]);
  const [savedRates, setSavedRates] = useState<number[]>([]);

  useEffect(() => {
    LocalStorage.allItems()
      .then((items) => {
        const storedRates = Object.keys(items)
          .filter((key) => key.startsWith(storagePrefix))
          .map((key) => parseVatRate(key.slice(storagePrefix.length)))
          .filter((value) => value !== null);
        setSavedRates((current) => [...new Set([...current, ...storedRates])]);
      })
      .catch(() => showToast({ style: Toast.Style.Failure, title: "Impossibile caricare le aliquote salvate" }));
  }, []);

  function selectRate(value: string) {
    if (value !== customRateOption) {
      setRate(Number(value));
      return;
    }

    push(
      <CustomRateForm
        onApply={setRate}
        onSave={(customRate) => setSavedRates((current) => [...new Set([...current, customRate])])}
      />,
    );
  }

  const rates = [...new Set([...standardRates, ...savedRates, rate])];
  const result = calculateVat(input, rate);
  const rows = result
    ? [
        { title: "Senza IVA", subtitle: `IVA scorporata −${result.removedVat} €`, amount: result.net, icon: Icon.Minus },
        { title: "Con IVA", subtitle: `IVA aggiunta +${result.addedVat} €`, amount: result.gross, icon: Icon.Plus },
      ]
    : [];

  return (
    <List
      filtering={false}
      searchText={input}
      onSearchTextChange={setInput}
      searchBarPlaceholder="Inserisci un importo in euro"
      searchBarAccessory={
        <List.Dropdown tooltip="Aliquota IVA" value={String(rate)} onChange={selectRate}>
          {rates.map((value) => (
            <List.Dropdown.Item key={value} title={`${value.toLocaleString("it-IT")}%`} value={String(value)} />
          ))}
          <List.Dropdown.Item title="Aliquota personalizzata…" value={customRateOption} />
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
                <Action.CopyToClipboard title="Copia Importo" content={amount} />
              </ActionPanel>
            }
          />
        ))
      ) : (
        <List.EmptyView
          icon={Icon.Calculator}
          title={input.trim() ? "Importo non valido" : "Inserisci un importo"}
          description="Per esempio 100 o 1.234,56."
        />
      )}
    </List>
  );
}
