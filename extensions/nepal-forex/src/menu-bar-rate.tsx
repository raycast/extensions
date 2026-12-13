import {
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  openCommandPreferences,
  showHUD,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRateSheet } from "./hooks/use-rate-sheet";
import { BANKS } from "./lib/banks";
import { rateLabel, rateValue } from "./lib/convert";
import { currencyIcon, formatRate } from "./lib/currency";
import { describeAge } from "./lib/dates";
import { readMenuCurrencies, MAX_MENU_CURRENCIES } from "./lib/menu-currencies";
import { commonPreferences } from "./lib/preferences";
import { Rate, RateKind } from "./lib/types";

/** "Fri, 11 Dec 2026 · 10:00 AM" → "Fri, 11 Dec" */
function shortDay(label: string): string {
  return label.split(" · ")[0].replace(/\s+\d{4}$/, "");
}

async function copy(value: number, label: string) {
  await Clipboard.copy(String(value));
  await showHUD(`Copied ${label} ${formatRate(value)}`);
}

function convert(code?: string) {
  return launchCommand({
    name: "convert-currency",
    type: LaunchType.UserInitiated,
    context: code ? { currency: code } : undefined,
  });
}

export default function MenuBarRate() {
  const { bank, currency } = commonPreferences();
  const { menuBarRate } = getPreferenceValues<Preferences.MenuBarRate>();
  const { data: menuCodes = [], isLoading: codesLoading } = useCachedPromise(readMenuCurrencies);
  const kind: RateKind = menuBarRate === "sell" ? "sell" : "buy";

  const { sheet, rates, published, isLoading, error, revalidate } = useRateSheet(bank, { silent: true });
  const bankName = BANKS[bank].name;
  const featured = rates.get(currency);
  // Codes added from Convert Currency, in the order added, minus the primary currency (shown on top).
  const pinned = menuCodes
    .map((code) => rates.get(code))
    .filter((r): r is Rate => Boolean(r) && r?.code !== currency)
    .slice(0, MAX_MENU_CURRENCIES);

  const failed = Boolean(error && !sheet);
  const per = (rate: Rate) => (rate.unit > 1 ? `${rate.unit} ${rate.code}` : rate.code);
  const source = published
    ? `${bankName} · ${shortDay(published.label)}${published.ageDays > 1 ? ` (${describeAge(published.ageDays)})` : ""}`
    : bankName;

  return (
    <MenuBarExtra
      title={featured ? `Rs ${formatRate(rateValue(featured, kind))}` : undefined}
      icon={failed ? { source: Icon.ExclamationMark, tintColor: Color.Red } : featured ? undefined : Icon.BankNote}
      isLoading={isLoading || codesLoading}
    >
      {failed ? (
        <MenuBarExtra.Section title={`${bankName} unavailable`}>
          <MenuBarExtra.Item title={error?.message ?? "Unknown error"} />
          <MenuBarExtra.Item title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </MenuBarExtra.Section>
      ) : (
        featured && (
          <MenuBarExtra.Section title={`${per(featured)} → NPR`}>
            <MenuBarExtra.Item
              title={rateLabel("buy")}
              subtitle={`Rs ${formatRate(featured.buy)}`}
              onAction={() => copy(featured.buy, `${featured.code} ${rateLabel("buy")}`)}
            />
            <MenuBarExtra.Item
              title={rateLabel("sell")}
              subtitle={`Rs ${formatRate(featured.sell)}`}
              onAction={() => copy(featured.sell, `${featured.code} ${rateLabel("sell")}`)}
            />
          </MenuBarExtra.Section>
        )
      )}

      {pinned.length > 0 && (
        <MenuBarExtra.Section>
          {pinned.map((rate) => (
            <MenuBarExtra.Item
              key={rate.code}
              icon={currencyIcon(rate.code)}
              title={per(rate)}
              subtitle={`Rs ${formatRate(rateValue(rate, kind))}`}
              onAction={() => copy(rateValue(rate, kind), `${rate.code} ${rateLabel(kind)}`)}
              alternate={
                <MenuBarExtra.Item
                  icon={Icon.Calculator}
                  title={`Convert ${rate.code}…`}
                  onAction={() => convert(rate.code)}
                />
              }
            />
          ))}
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section title={sheet ? source : undefined}>
        <MenuBarExtra.Item
          title="Convert Currency…"
          icon={Icon.Calculator}
          shortcut={{ modifiers: ["cmd"], key: "k" }}
          onAction={() => convert(featured?.code)}
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={{ modifiers: ["cmd"], key: "r" }}
          onAction={revalidate}
        />
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Settings…"
          icon={Icon.Gear}
          shortcut={{ modifiers: ["cmd"], key: "," }}
          onAction={openCommandPreferences}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
