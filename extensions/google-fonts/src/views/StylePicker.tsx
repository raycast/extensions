import { useState } from "react";
import { Action, Color, Grid, Icon } from "@raycast/api";
import { FontActions } from "../actions/FontActions";
import { previewContent } from "../components/badges";
import { useStylePreviews } from "../hooks/useStylePreviews";
import type { Family, StyleKey } from "../types/catalog";
import { defaultSelection, type Selection, tileStyle } from "../utils/css2";
import { formatCount } from "../utils/format";
import { describeEmbed, styleLabel, variableSummary } from "../utils/styles";

const VARIABLE = "variable";

/**
 * Pick what to embed: the full variable range, or specific static styles, each tile drawn in its own
 * style. The copy actions always reflect the current picks; with nothing picked they use the family's default.
 */
export function StylePicker({ family }: { family: Family }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const previews = useStylePreviews(family);

  const selection: Selection = picked.has(VARIABLE)
    ? { kind: "variable" }
    : picked.size > 0
      ? { kind: "styles", styles: family.styles.filter((s) => picked.has(s)) }
      : defaultSelection(family);

  // Variable and static picks are exclusive: the variable range already contains every static style.
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(id === VARIABLE ? [] : [...prev].filter((p) => p !== VARIABLE));
      if (prev.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const item = (id: string, style: StyleKey, title: string, subtitle?: string) => {
    const on = picked.has(id);
    return (
      <Grid.Item
        key={id}
        id={id}
        title={title}
        subtitle={subtitle}
        content={previewContent(family, previews.states.get(style), { style })}
        accessory={on ? { icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Selected" } : undefined}
        actions={
          <FontActions
            family={family}
            selection={selection}
            leading={
              <Action
                title={on ? "Deselect" : "Select"}
                icon={on ? Icon.Circle : Icon.CheckCircle}
                onAction={() => toggle(id)}
              />
            }
          />
        }
      />
    );
  };

  const header = describeEmbed(family, selection, picked.size > 0);
  const rendering =
    previews.done < previews.total
      ? `Rendering styles ${formatCount(previews.done)} of ${formatCount(previews.total)}`
      : undefined;

  return (
    <Grid
      columns={4}
      aspectRatio="3/2"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Medium}
      navigationTitle={`${family.family} Styles`}
      searchBarPlaceholder={`Filter ${family.family} styles…`}
    >
      <Grid.Section title={header.title} subtitle={rendering ?? header.detail}>
        {family.axes.length > 0 ? item(VARIABLE, tileStyle(family), "Variable", variableSummary(family)) : null}
        {family.styles.map((style) => item(style, style, styleLabel(style)))}
      </Grid.Section>
    </Grid>
  );
}
