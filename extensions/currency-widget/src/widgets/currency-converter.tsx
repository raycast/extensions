import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Toast,
  Widget,
  getPreferenceValues,
  openExtensionPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { currencyName, formatAmount, formatMoney, formatNumber, formatTime } from "../lib/format";
import { parseInputs } from "../lib/inputs";
import { getRate } from "../lib/rates";

// Raycast adds its own "Configure Widget" to every card's actions, so this is only used as the
// click target of the "Not set up correctly" card. It opens the same extension settings page.
async function openSettings() {
  try {
    await openExtensionPreferences();
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't open settings",
      message: "Use Configure Widget from the card's actions instead",
    });
  }
}

// Action.CopyToClipboard's built-in "Copied" HUD is refused inside widgets, so copy by hand
// and treat the confirmation as optional.
async function copy(value: string) {
  await Clipboard.copy(value);
  try {
    await showHUD(`Copied ${value}`);
  } catch {
    // Feedback UI unavailable here; the value is already on the clipboard.
  }
}

const openSettingsAction = <Action title="Open Settings" icon={Icon.Gear} onAction={openSettings} />;

export default function CurrencyConverter() {
  const input = parseInputs(getPreferenceValues<Preferences.Widgets.CurrencyConverter>());

  const { data, error, isLoading, revalidate } = useCachedPromise(getRate, [input.from ?? "", input.to ?? ""], {
    execute: input.ok,
    // The default failure toast would throw inside a widget run.
    onError: () => {},
  });

  const refreshAction = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  const problem = !input.ok ? input.problems.join(" · ") : data && !data.ok ? data.problem : undefined;
  if (problem) {
    return (
      <Widget.Stats
        isLoading={false}
        actions={
          <ActionPanel>
            {openSettingsAction}
            {refreshAction}
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Not set up correctly" subtitle={`${problem} – please check the widget settings`} />
      </Widget.Stats>
    );
  }

  if (!input.ok || !data?.ok) {
    if (error && !isLoading) {
      return (
        <Widget.Stats isLoading={false} actions={<ActionPanel>{refreshAction}</ActionPanel>}>
          <Widget.EmptyState title="Couldn't load rates" subtitle="Check your connection – retries automatically" />
        </Widget.Stats>
      );
    }
    return <Widget.Stats isLoading={isLoading} />;
  }

  const { amount, from, to } = input;
  const result = amount * data.rate;
  const inverse = 1 / data.rate;
  const tooltip = `${currencyName(from)} → ${currencyName(to)} · ${data.source} · ${formatTime(data.fetchedAt)}`;
  const isStale = Boolean(error);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Copy Result" icon={Icon.Clipboard} onAction={() => copy(formatMoney(result, to))} />
          <Action title="Copy Number" icon={Icon.Hashtag} onAction={() => copy(formatNumber(result, to))} />
          {refreshAction}
        </ActionPanel>
      }
    >
      <Widget.Stats.Item
        id="result"
        title={`${formatAmount(amount)} ${from} → ${to}`}
        value={formatMoney(result, to)}
        isStale={isStale}
        tooltip={tooltip}
      />
      <Widget.Stats.Item
        id="inverse"
        title={`1 ${to} → ${from}`}
        value={formatMoney(inverse, from)}
        isStale={isStale}
        tooltip={tooltip}
      />
    </Widget.Stats>
  );
}
