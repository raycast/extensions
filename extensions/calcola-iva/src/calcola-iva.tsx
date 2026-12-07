import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { calculateVat } from "./vat";

const rates = ["22", "10", "5", "4"];

export default function CalcolaIva() {
  const [input, setInput] = useState("");
  const [rate, setRate] = useState(rates[0]);
  const result = calculateVat(input, Number(rate));
  const rows = result
    ? [
        { title: "Senza IVA", subtitle: `IVA scorporata −${result.removedVat} €`, amount: result.net, icon: Icon.Minus },
        { title: "Con IVA", subtitle: `IVA aggiunta +${result.addedVat} €`, amount: result.gross, icon: Icon.Plus },
      ]
    : [];

  return (
    <List
      filtering={false}
      onSearchTextChange={setInput}
      searchBarPlaceholder="Inserisci un importo in euro"
      searchBarAccessory={
        <List.Dropdown tooltip="Aliquota IVA" value={rate} onChange={setRate}>
          {rates.map((value) => (
            <List.Dropdown.Item key={value} title={`${value}%`} value={value} />
          ))}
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
