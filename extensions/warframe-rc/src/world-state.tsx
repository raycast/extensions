import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getPlatform, getWorldState } from "./lib/api";
import { formatEta, invasionRewardLabel, titleCase } from "./lib/format";
import { imageSource } from "./lib/images";

export default function Command() {
  const platform = getPlatform();
  const { isLoading, data, error, revalidate } = useCachedPromise(getWorldState, [platform], {
    keepPreviousData: true,
  });

  const activeInvasions = (data?.invasions ?? []).filter((invasion) => !invasion.completed);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter world state…">
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load world state"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : !data && isLoading ? null : (
        <>
          <List.Section title="Open World Cycles">
            {data?.cetus ? (
              <List.Item
                title="Cetus / Earth"
                subtitle={data.cetus.isDay ? "Day" : "Night"}
                icon={data.cetus.isDay ? Icon.Sun : Icon.Moon}
                accessories={[
                  { tag: { value: titleCase(data.cetus.state), color: data.cetus.isDay ? Color.Yellow : Color.Blue } },
                  { text: data.cetus.timeLeft || formatEta(data.cetus.expiry), icon: Icon.Clock },
                ]}
                actions={
                  <ActionPanel>
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel>
                }
              />
            ) : null}
            {data?.vallis ? (
              <List.Item
                title="Orb Vallis"
                subtitle={data.vallis.isWarm ? "Warm" : "Cold"}
                icon={Icon.Cloud}
                accessories={[
                  {
                    tag: {
                      value: titleCase(data.vallis.state),
                      color: data.vallis.isWarm ? Color.Orange : Color.Blue,
                    },
                  },
                  { text: data.vallis.timeLeft || formatEta(data.vallis.expiry), icon: Icon.Clock },
                ]}
                actions={
                  <ActionPanel>
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel>
                }
              />
            ) : null}
            {data?.cambion ? (
              <List.Item
                title="Cambion Drift"
                subtitle={titleCase(data.cambion.state)}
                icon={Icon.Globe}
                accessories={[{ text: data.cambion.timeLeft || formatEta(data.cambion.expiry), icon: Icon.Clock }]}
                actions={
                  <ActionPanel>
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel>
                }
              />
            ) : null}
          </List.Section>

          {data?.sortie ? (
            <List.Section title={`Sortie — ${data.sortie.boss}`} subtitle={formatEta(data.sortie.expiry)}>
              {data.sortie.variants.map((variant, index) => (
                <List.Item
                  key={`${variant.node}-${index}`}
                  title={`${index + 1}. ${variant.missionType}`}
                  subtitle={variant.node}
                  icon={Icon.Flag}
                  accessories={[{ text: variant.modifier }]}
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard
                        title="Copy Mission"
                        content={`${variant.missionType} @ ${variant.node} — ${variant.modifier}`}
                      />
                      <Action.CopyToClipboard
                        title="Copy Modifier Description"
                        content={variant.modifierDescription || variant.modifier}
                      />
                      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ) : null}

          {data?.archonHunt ? (
            <List.Section title={`Archon Hunt — ${data.archonHunt.boss}`} subtitle={formatEta(data.archonHunt.expiry)}>
              {data.archonHunt.missions.map((mission, index) => (
                <List.Item
                  key={`${mission.node}-${index}`}
                  title={`${index + 1}. ${mission.type}`}
                  subtitle={mission.node}
                  icon={imageSource(
                    data.archonHunt.boss.includes("Boreal")
                      ? "TNWArchonItemBoreal.png"
                      : data.archonHunt.boss.includes("Amar")
                        ? "TNWArchonItemAmar.png"
                        : data.archonHunt.boss.includes("Nira")
                          ? "TNWArchonItemNira.png"
                          : undefined,
                    Icon.Crown,
                  )}
                  accessories={[{ text: data.archonHunt.faction }]}
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard title="Copy Mission" content={`${mission.type} @ ${mission.node}`} />
                      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ) : null}

          <List.Section title="Invasions" subtitle={`${activeInvasions.length} active`}>
            {activeInvasions.length === 0 ? (
              <List.Item title="No active invasions" icon={Icon.Tray} />
            ) : (
              activeInvasions.map((invasion) => {
                const attackerThumb = invasion.attacker.reward?.thumbnail;
                const defenderThumb = invasion.defender.reward?.thumbnail;
                const rewardIcon = attackerThumb || defenderThumb;

                return (
                  <List.Item
                    key={invasion.id}
                    title={invasion.node}
                    subtitle={`${invasion.attacker.faction} vs ${invasion.defender.faction}`}
                    icon={rewardIcon ? { source: rewardIcon } : Icon.TwoArrowsClockwise}
                    accessories={[
                      ...(attackerThumb ? [{ icon: { source: attackerThumb } }] : []),
                      ...(defenderThumb ? [{ icon: { source: defenderThumb } }] : []),
                      { text: `${Math.round(invasion.completion)}%` },
                      {
                        tag: {
                          value: invasionRewardLabel(invasion, "attacker").split(",")[0] || "Reward",
                          color: Color.Blue,
                        },
                      },
                    ]}
                    actions={
                      <ActionPanel>
                        <Action.CopyToClipboard
                          title="Copy Invasion"
                          content={`${invasion.node}: ${invasion.attacker.faction} (${invasionRewardLabel(invasion, "attacker")}) vs ${invasion.defender.faction} (${invasionRewardLabel(invasion, "defender")})`}
                        />
                        {attackerThumb ? (
                          <Action.OpenInBrowser title="Open Attacker Reward Image" url={attackerThumb} />
                        ) : null}
                        {defenderThumb ? (
                          <Action.OpenInBrowser title="Open Defender Reward Image" url={defenderThumb} />
                        ) : null}
                        <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                      </ActionPanel>
                    }
                  />
                );
              })
            )}
          </List.Section>
        </>
      )}
    </List>
  );
}
