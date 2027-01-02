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
import { convert, parseQuery, rateHover, rateLabel } from "./lib/convert";
import { currencyIcon, currencyLabel, currencyName, formatMoney, NPR } from "./lib/currency";
import { describeAge } from "./lib/dates";
import { ConverterContext } from "./lib/launch";
import { MAX_MENU_CURRENCIES, readMenuCurrencies, writeMenuCurrencies } from "./lib/menu-currencies";
import { BANK_NAME, BANK_WEBSITE } from "./lib/nrb";
import { primaryCurrency } from "./lib/preferences";
import { Rate, RateKind } from "./lib/types";

// Not Common.Save: this action switches the source currency, it doesn't save anything.
const CONVERT_FROM_SHORTCUT: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "s" },
  Windows: { modifiers: ["ctrl"], key: "s" },
};

/** Both published rates for the currency. */
function rateTooltip(rate: Rate): string {
  const per = rate.unit > 1 ? ` (per ${rate.unit} ${rate.code})` : "";
  return `${rateHover(rate).replace("\n", " • ")}${per}`;
}

export default function ConvertCurrency({
  launchContext,
  fallbackText,
}: LaunchProps<{ launchContext?: ConverterContext }>) {
  const primary = primaryCurrency();
  const { conversionRate } = getPreferenceValues<Preferences.ConvertCurrency>();
  const kind: RateKind = conversionRate === "sell" ? "sell" : "buy";

  const [selectedCode, setSelectedCode] = useState(launchContext?.currency ?? primary);
  const [searchText, setSearchText] = useState(fallbackText ?? "");

  const { sheet, rates: sheetRates, published, isLoading, error, revalidate } = useRateSheet();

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
  // "100 eur" converts from EUR without touching the dropdown. A code NRB doesn't publish is rejected
  // rather than silently converting the dropdown currency instead.
  const typedCode = query?.code && (query.code === NPR || sheetRates.has(query.code)) ? query.code : undefined;
  const unknownCode = sheet && query?.code && !typedCode ? query.code : undefined;
  const sourceCode = typedCode ?? selectedCode;
  const sourceName = currencyName(sourceCode, sheetRates.get(sourceCode)?.name);
  const invalidInput = searchText.trim() !== "" && !query;

  const rows = useMemo(() => {
    if (!sheet) return [];
    const targets = [NPR, ...sheet.rates.map((r) => r.code)].filter((code) => code !== sourceCode);
    return targets.flatMap((code) => {
      const value = convert(amount, sourceCode, code, sheetRates, kind);
      if (value === undefined) return [];
      const rate = sheetRates.get(code === NPR ? sourceCode : code);
      return [{ code, value, name: currencyName(code, sheetRates.get(code)?.name), rate }];
    });
  }, [sheet, sheetRates, amount, sourceCode, kind]);

  // Section header: bank, rate in use and the day the rates are from.
  const sectionSubtitle = published
    ? `${published.label}${published.ageDays > 0 ? ` (${describeAge(published.ageDays)})` : ""}`
    : undefined;

  const commonActions = (
    <>
      <ActionPanel.Section>
        <Action
          title="Refresh Rates"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
        <Action.OpenInBrowser
          title={`Open ${BANK_NAME} Website`}
          url={BANK_WEBSITE}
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
          title={`Couldn't load ${BANK_NAME} rates`}
          description={`${error.message}\nPress ↵ to retry.`}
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
          title={`${BANK_NAME} doesn't publish ${unknownCode}`}
          description="Check the currency code or pick a currency from the dropdown."
          actions={<ActionPanel>{commonActions}</ActionPanel>}
        />
      ) : (
        <List.Section
          title={`${formatMoney(amount, sourceCode, 0)} ${sourceCode}`}
          subtitle={
            sheet
              ? [BANK_NAME, rateLabel(kind), sectionSubtitle && `Rates of ${sectionSubtitle}`]
                  .filter(Boolean)
                  .join(" • ")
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
                    tooltip: row.rate ? rateTooltip(row.rate) : undefined,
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
                      {row.code !== NPR && row.code !== primary && (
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
