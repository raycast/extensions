import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Widget,
  getPreferenceValues,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { currencyName, formatAmount, formatMoney, formatNumber, formatTime } from "../lib/format";
import { parseInputs } from "../lib/inputs";
import { getRate } from "../lib/rates";

// Raycast adds its own "Configure Widget" to every card's actions, so this is only used as the
// click target of the "Not set up correctly" card. It opens the same extension settings page.
async function openSettings() {
  try {
    await openExtensionPreferences();
  } catch (error) {
    await showFailureToast(error, {
      title: "Couldn't open settings",
      message: "Use Configure Widget from the card's actions instead",
    });
  }
}

// Action.CopyToClipboard's built-in "Copied" HUD is refused inside widgets, so copy by hand.
async function copy(value: string) {
  await Clipboard.copy(value);
  await showHUD(`Copied ${value}`);
}

export default function CurrencyConverter() {
  const input = parseInputs(getPreferenceValues<Preferences.Widgets.CurrencyConverter>());

  const { data, error, isLoading, revalidate } = useCachedPromise(getRate, [input.from ?? "", input.to ?? ""], {
    execute: input.ok,
    // Load errors are shown on the card itself.
    onError: () => {},
  });

  const problem = !input.ok ? input.problems.join(" · ") : data && !data.ok ? data.problem : undefined;
  const conversion =
    input.ok && data?.ok && !problem
      ? {
          ...input,
          result: input.amount * data.rate,
          inverse: 1 / data.rate,
          tooltip: `${currencyName(input.from)} → ${currencyName(input.to)} · ${data.source} · ${formatTime(data.fetchedAt)}`,
        }
      : undefined;

  const refreshAction = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {problem ? <Action title="Open Settings" icon={Icon.Gear} onAction={openSettings} /> : null}
          {conversion ? (
            <>
              <Action
                title="Copy Result"
                icon={Icon.Clipboard}
                onAction={() => copy(formatMoney(conversion.result, conversion.to))}
              />
              <Action
                title="Copy Number"
                icon={Icon.Hashtag}
                onAction={() => copy(formatNumber(conversion.result, conversion.to))}
              />
            </>
          ) : null}
          {refreshAction}
        </ActionPanel>
      }
    >
      {problem ? (
        <Widget.EmptyState title="Not set up correctly" subtitle={`${problem} – please check the widget settings`} />
      ) : error ? (
        <Widget.EmptyState title="Couldn't load rates" subtitle="Check your connection – retries automatically" />
      ) : (
        <Widget.EmptyState title="No rate yet" subtitle="Refresh to fetch the latest rate" />
      )}
      {conversion ? (
        <>
          <Widget.Stats.Item
            id="result"
            title={`${formatAmount(conversion.amount)} ${conversion.from} → ${conversion.to}`}
            value={formatMoney(conversion.result, conversion.to)}
            isStale={Boolean(error)}
            tooltip={conversion.tooltip}
          />
          <Widget.Stats.Item
            id="inverse"
            title={`1 ${conversion.to} → ${conversion.from}`}
            value={formatMoney(conversion.inverse, conversion.from)}
            isStale={Boolean(error)}
            tooltip={conversion.tooltip}
          />
        </>
      ) : null}
    </Widget.Stats>
  );
}
