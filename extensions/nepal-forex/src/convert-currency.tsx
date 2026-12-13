import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { useRateSheet } from "./hooks/use-rate-sheet";
import { BANK_IDS, BANKS } from "./lib/banks";
import {
  applyBelow50,
  buyLabel,
  convert,
  LARGE_NOTE_LABEL,
  LARGE_NOTE_SHORT,
  parseQuery,
  rateLabel,
  SMALL_NOTE_LABEL,
  SMALL_NOTE_SHORT,
} from "./lib/convert";
import { currencyIcon, currencyLabel, currencyName, formatMoney, formatRate, NPR } from "./lib/currency";
import { describeAge } from "./lib/dates";
import { ConverterContext } from "./lib/launch";
import { MAX_MENU_CURRENCIES, readMenuCurrencies, writeMenuCurrencies } from "./lib/menu-currencies";
import { commonPreferences } from "./lib/preferences";
import { BankId, Rate, RateKind } from "./lib/types";

// Not Common.Save: this action switches the source currency, it doesn't save anything.
const CONVERT_FROM_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "s" },
  Windows: { modifiers: ["ctrl"], key: "s" },
};

/** Both rates the bank publishes for the currency. */
function rateTooltip(rate: Rate, showSmall: boolean): string {
  const per = rate.unit > 1 ? ` (per ${rate.unit} ${rate.code})` : "";
  const buying =
    showSmall && rate.buySmallNotes !== undefined && !rate.buyIsBelow50
      ? `${LARGE_NOTE_LABEL}: Rs ${formatRate(rate.buy)} • ${SMALL_NOTE_LABEL}: Rs ${formatRate(rate.buySmallNotes)}`
      : `${buyLabel(rate)}: Rs ${formatRate(rate.buy)}`;
  return `${buying} • ${rateLabel("sell")}: Rs ${formatRate(rate.sell)}${per}`;
}

export default function ConvertCurrency({
  launchContext,
  fallbackText,
}: LaunchProps<{ launchContext?: ConverterContext }>) {
  const defaults = commonPreferences();
  const { conversionRate } = getPreferenceValues<Preferences.ConvertCurrency>();
  const kind: RateKind = conversionRate === "sell" ? "sell" : "buy";

  const [bank, setBank] = useState<BankId>(launchContext?.bank ?? defaults.bank);
  const [selectedCode, setSelectedCode] = useState(launchContext?.currency ?? defaults.currency);
  const [searchText, setSearchText] = useState(fallbackText ?? "");

  const { sheet, rates: sheetRates, published, isLoading, error, revalidate } = useRateSheet(bank);

  const { data: menuCodes = [], mutate: mutateMenuCodes } = useCachedPromise(readMenuCurrencies);

  async function toggleMenuCurrency(code: string) {
    const listed = menuCodes.includes(code);
    if (!listed && menuCodes.length >= MAX_MENU_CURRENCIES) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Menu bar list is full",
        message: `Remove a currency first (up to ${MAX_MENU_CURRENCIES}).`,
      });
      return;
    }
    const next = listed ? menuCodes.filter((c) => c !== code) : [...menuCodes, code];
    await mutateMenuCodes(writeMenuCurrencies(next), { optimisticUpdate: () => next });
    await showToast({
      style: Toast.Style.Success,
      title: listed ? `Removed ${code} from menu bar` : `Added ${code} to menu bar`,
    });
  }

  const query = useMemo(() => parseQuery(searchText), [searchText]);
  const amount = query?.amount ?? 1;
  // "100 eur" converts from EUR without touching the dropdown. A code the bank doesn't publish is rejected
  // rather than silently converting the dropdown currency instead.
  const typedCode = query?.code && (query.code === NPR || sheetRates.has(query.code)) ? query.code : undefined;
  const unknownCode = sheet && query?.code && !typedCode ? query.code : undefined;
  const sourceCode = typedCode ?? selectedCode;
  const sourceName = currencyName(sourceCode, sheetRates.get(sourceCode)?.name);
  const invalidInput = searchText.trim() !== "" && !query;

  // Small Notes: buying under 50 units uses the below-50 rate, only if the setting is on, the bank allows it
  // and publishes the rate.
  const sourceRate = sheetRates.get(sourceCode);
  const smallRate =
    defaults.smallNote && BANKS[bank].smallNotes && kind === "buy" ? sourceRate?.buySmallNotes : undefined;
  const below50 = smallRate !== undefined && amount < 50;
  const rates = useMemo(() => {
    if (!below50 || !sourceRate) return sheetRates;
    return new Map(sheetRates).set(sourceCode, applyBelow50(sourceRate));
  }, [sheetRates, below50, sourceRate, sourceCode]);

  const rows = useMemo(() => {
    if (!sheet) return [];
    const targets = [NPR, ...sheet.rates.map((r) => r.code)].filter((code) => code !== sourceCode);
    return targets.flatMap((code) => {
      const value = convert(amount, sourceCode, code, rates, kind);
      if (value === undefined) return [];
      const rate = rates.get(code === NPR ? sourceCode : code);
      return [{ code, value, name: currencyName(code, rates.get(code)?.name), rate }];
    });
  }, [sheet, rates, amount, sourceCode, kind]);

  const bankName = BANKS[bank].name;
  const activeRate = smallRate === undefined ? rateLabel(kind) : below50 ? SMALL_NOTE_SHORT : LARGE_NOTE_SHORT;
  // Section header: bank, rate in use and the day the rates are from.
  const sectionSubtitle = published
    ? `${published.label}${published.ageDays > 0 ? ` (${describeAge(published.ageDays)})` : ""}`
    : undefined;

  const commonActions = (
    <>
      <ActionPanel.Section title="Rate Source">
        {BANK_IDS.map((id) => (
          <Action
            key={id}
            title={BANKS[id].name}
            icon={id === bank ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Building}
            onAction={() => setBank(id)}
          />
        ))}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh Rates"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action.OpenInBrowser
          title={`Open ${bankName} Website`}
          url={BANKS[bank].website}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </ActionPanel.Section>
    </>
  );

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={`Amount in ${sourceName}, e.g. 1600, 2.5k or 100 usd`}
      searchBarAccessory={
        <List.Dropdown tooltip="Convert From" value={selectedCode} onChange={setSelectedCode}>
          <List.Dropdown.Section title="Home Currency">
            <List.Dropdown.Item
              icon={currencyIcon(NPR)}
              title={currencyLabel(NPR)}
              value={NPR}
              keywords={[NPR, currencyName(NPR)]}
            />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Foreign Currencies">
            {sheet?.rates.map((r) => (
              <List.Dropdown.Item
                key={r.code}
                icon={currencyIcon(r.code)}
                title={currencyLabel(r.code, r.name)}
                value={r.code}
                keywords={[r.code, currencyName(r.code, r.name)]}
              />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {error && !sheet ? (
        <List.EmptyView
          icon={{ source: Icon.WifiDisabled, tintColor: Color.Red }}
          title={`Couldn't load ${bankName} rates`}
          description={`${error.message}\nPress ↵ to retry or choose another rate source from the actions.`}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              {commonActions}
            </ActionPanel>
          }
        />
      ) : invalidInput ? (
        <List.EmptyView
          icon={Icon.Calculator}
          title="Type an amount to convert"
          description="Examples: 1600 · 1,250.50 · 2.5k · 1l · 1cr · 100 usd"
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      ) : unknownCode ? (
        <List.EmptyView
          icon={{ source: Icon.QuestionMarkCircle, tintColor: Color.Orange }}
          title={`${bankName} doesn't publish ${unknownCode}`}
          description="Check the currency code, pick a currency from the dropdown or choose another rate source from the actions."
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      ) : (
        <List.Section
          title={`${formatMoney(amount, sourceCode, 0)} ${sourceCode}`}
          subtitle={
            sheet
              ? [bankName, activeRate, sectionSubtitle && `Rates of ${sectionSubtitle}`].filter(Boolean).join(" • ")
              : undefined
          }
        >
          {rows.map((row) => {
            const formatted = formatMoney(row.value, row.code);
            const plain = row.value.toFixed(row.value < 1 ? 4 : 2);
            return (
              <List.Item
                key={row.code}
                icon={currencyIcon(row.code)}
                title={row.code}
                subtitle={formatted}
                accessories={[
                  {
                    text: row.name,
                    tooltip: row.rate ? rateTooltip(row.rate, defaults.smallNote && BANKS[bank].smallNotes) : undefined,
                  },
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action.CopyToClipboard title="Copy to Clipboard" content={plain} />
                      <Action.CopyToClipboard
                        title="Copy with Currency"
                        content={formatted}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                      <Action.Paste content={plain} />
                      <Action
                        title={`Convert from ${row.code}`}
                        icon={Icon.Switch}
                        shortcut={CONVERT_FROM_SHORTCUT}
                        onAction={() => {
                          setSelectedCode(row.code);
                          setSearchText(query ? String(Number(row.value.toFixed(4))) : "");
                        }}
                      />
                      {row.code !== NPR && row.code !== defaults.currency && (
                        <Action
                          title={menuCodes.includes(row.code) ? "Remove from Menu Bar" : "Add to Menu Bar"}
                          icon={menuCodes.includes(row.code) ? Icon.MinusCircle : Icon.PlusCircle}
                          shortcut={{
                            macOS: { modifiers: ["cmd", "shift"], key: "m" },
                            Windows: { modifiers: ["ctrl", "shift"], key: "m" },
                          }}
                          onAction={() => toggleMenuCurrency(row.code)}
                        />
                      )}
                    </ActionPanel.Section>
                    {commonActions}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
