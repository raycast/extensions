import { Icon, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { ERROR_IN_VIEW } from "../lib/actions";
import { BAND_COLOR } from "../lib/colors";
import { quotaEmptyState, quotaGauges } from "../lib/gauges";
import { lancettaShowsRemaining } from "../lib/lancetta";
import { loadSnapshot, nowSeconds } from "../lib/snapshot";
import { QuotaActions } from "../lib/widget-actions";

/** Each agent's icon inside its rings, as Show Quota and Agent Sessions mark them; any other agent keeps its title. */
const AGENT_ICON: Record<string, Icon> = { Claude: Icon.Stars, Codex: Icon.Code };

/** Lancetta's default poll: a visible card reads `usage.json` again as often as the app rewrites it. */
const REREAD_MS = 45 * 1000;

/**
 * Each agent's 5-hour window and week as rings, from the `usage.json` Lancetta writes: the widget
 * never asks an agent, so no second keychain dialog and no second poller. Hidden, the manifest's
 * `interval` keeps the card current.
 */
export default function AgentQuota() {
  // a failed read is the card's empty state, never a toast: a widget cannot raise one on its own
  const { data, isLoading, error, revalidate } = usePromise(loadSnapshot, [], ERROR_IN_VIEW);
  // read again with the snapshot, so a card left open follows Lancetta's Show Remaining
  const { data: showLeft, isLoading: settingLoading, revalidate: rereadSetting } = usePromise(lancettaShowsRemaining);

  useEffect(() => {
    const timer = setInterval(() => {
      revalidate();
      rereadSetting();
    }, REREAD_MS);
    return () => clearInterval(timer);
  }, [revalidate, rereadSetting]);

  const gauges = data ? quotaGauges(data, nowSeconds(), showLeft === true) : [];
  const empty = quotaEmptyState(error);

  return (
    <Widget.Gauges
      isLoading={isLoading || (settingLoading && showLeft === undefined)}
      variant="ring"
      actions={<QuotaActions fix={empty.fix} />}
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {gauges.map(({ id, agent, tone, ...gauge }) => (
        <Widget.Gauges.Item key={id} {...gauge} icon={AGENT_ICON[agent]} color={tone && BAND_COLOR[tone]} />
      ))}
    </Widget.Gauges>
  );
}
