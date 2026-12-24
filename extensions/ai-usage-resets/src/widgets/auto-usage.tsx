import { Widget, Color, Icon, getPreferenceValues } from "@raycast/api";
import { useClocks, type Clock } from "../shared";
import { layout, type Block } from "../layout.mts";
import { describe, hue, label, mark, meterLabel, ring } from "../presentation";
import { actions } from "../widget-actions";

function render(b: Block, c: Clock, compact: boolean): Widget.List.Item.Props {
  const id = b.id,
    { ends, zone, now } = c;
  switch (b.type) {
    case "head": {
      const full = b.owner === "expiry";
      const plan = b.owner === "codex" ? c.data.codex?.snapshot?.plan : undefined;
      return {
        id,
        title: b.title,
        subtitle: plan,
        icon: b.owner === "expiry" ? "timer.svg" : mark(b.owner),
        accessories: [
          {
            text: full ? (ends ? zone.label(now) : "Time left") : ends ? "Resets at" : "Resets in",
            tooltip: full
              ? "One-time full reset expiry"
              : "Automatic limits · Click to switch to " + (ends ? "time remaining" : "dates"),
          },
        ],
      };
    }
    case "meter": {
      const { item: m, pair } = b;
      const t = meterLabel(m, c);
      const title = compact ? "Claude " + (m.key === "weekly" ? "week" : m.name) : m.name;
      const number = (n: typeof m) => ({
        value: n.used + "%",
        color: n.stale ? Color.SecondaryText : Color.PrimaryText,
      });
      const rhs = { text: { value: t.time, color: hue(m.provider) }, tooltip: t.tooltip };
      if (pair) {
        const f = meterLabel(pair, c);
        return {
          id,
          icon: { value: ring(m), tooltip: t.tooltip },
          title: (ends ? "Week " : "Weekly ") + m.used + "%",
          accessories: [
            {
              icon: ring(pair),
              text: { value: "Fable " + pair.used + "%", color: Color.PrimaryText },
              tooltip: f.tooltip,
            },
            rhs,
          ],
        };
      }
      return {
        id,
        icon: { value: ring(m), tooltip: t.tooltip },
        title,
        subtitle: number(m),
        accessories: [rhs],
      };
    }
    case "checked":
      return {
        id,
        icon: { source: Icon.Clock, tintColor: Color.SecondaryText },
        title: b.stale ? "Last reading" : "Checked",
        accessories: [
          {
            text: zone.stamp(b.at),
            tooltip: zone.label(b.at) + " · " + (b.stale ? "Saved reading" : "Read-only check"),
          },
        ],
      };
    case "notice":
      return {
        id,
        title: b.text,
        icon: Icon.Info,
        accessories: [{ text: "Details", tooltip: "Choose View All Reset Times" }],
      };
    case "credit": {
      const d = describe(b.item, c);
      return {
        id,
        title: label(b.item.provider),
        icon: mark(b.item.provider),
        accessories: [
          {
            text: {
              value: d.text,
              color: b.item.status === "expired" ? Color.SecondaryText : hue(b.item.provider),
            },
            tooltip: d.hint,
          },
        ],
      };
    }
  }
}

export default function UsageAndResets() {
  const clock = useClocks(getPreferenceValues<Preferences.Widgets.AutoUsage>());
  const groups = layout(clock.p, clock.data, clock.now);
  const rows = groups.flatMap((g) => g.map((b) => render(b, clock, g[0].type === "meter")));
  return (
    <Widget.List layout="rows" isLoading={clock.loading} actions={actions(clock)}>
      <Widget.EmptyState title="Usage &amp; Resets" subtitle="Choose subscriptions in settings" />
      {rows.map((row) => (
        <Widget.List.Item key={row.id} {...row} />
      ))}
    </Widget.List>
  );
}
