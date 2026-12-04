import { Action, ActionPanel, Color, Detail, Icon, Keyboard, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { parseColor, resolvePair, toHex } from "../lib/color";
import { analyze, formatLc, formatRatio, passesTarget, targetLabel } from "../lib/contrast";
import { DISTINCTNESS_LABEL, VISIONS, colorDistance, distinctness, simulate } from "../lib/cvd";
import { pickAgain } from "../lib/launch";
import { previewImage } from "../lib/preview";
import { getPreferences, useFontSettings } from "../lib/settings";
import { PickTarget } from "../lib/types";
import ContrastResult from "./ContrastResult";

type Props = { foreground: string; background: string };

/** Shows a color pair as people with each type of color blindness see it, with contrast for each. */
export default function VisionResult(props: Props) {
  const { push } = useNavigation();
  const { fixTarget } = getPreferences();
  const font = useFontSettings();
  const [colors, setColors] = useState({ foreground: props.foreground, background: props.background });

  const result = useMemo(() => {
    const parsedFg = parseColor(colors.foreground);
    const parsedBg = parseColor(colors.background);
    if (!parsedFg || !parsedBg) return undefined;
    const { fg, bg } = resolvePair(parsedFg, parsedBg);
    const rows = VISIONS.map((info) => {
      const simFg = simulate(fg, info.vision);
      const simBg = simulate(bg, info.vision);
      const distance = colorDistance(simFg, simBg);
      return {
        ...info,
        fg: simFg,
        bg: simBg,
        report: analyze(simFg, simBg, font.sizePx, font.weight),
        pass: passesTarget(simFg, simBg, fixTarget, font.sizePx, font.weight),
        distance,
        distinct: distinctness(distance),
      };
    });
    return { fg, bg, rows };
  }, [colors.foreground, colors.background, font.sizePx, font.weight, fixTarget]);

  if (font.isLoading) return <Detail isLoading />;
  if (!result) return <Detail markdown="These colors are not valid. Run the command again with two colors." />;

  const { fg, bg, rows } = result;
  const target = targetLabel(fixTarget);
  const failing = rows.filter((row) => !row.pass);
  const hardToTell = rows.filter((row) => row.distinct !== "distinct");

  const lines: string[] = [];
  lines.push(`### Color blindness — \`${toHex(fg)}\` on \`${toHex(bg)}\``);
  lines.push(
    failing.length === 0
      ? `**✓ Passes ${target}** at ${font.sizePx}px · ${font.weight} for every vision type.`
      : `**✗ Fails ${target}** for ${failing.map((row) => row.title).join(", ")} at ${font.sizePx}px · ${font.weight}.`,
  );
  if (hardToTell.length > 0) {
    lines.push(
      `_Hard to tell apart for ${hardToTell.map((row) => row.title).join(", ")}. Do not use these two colors alone to show a difference (for example error and success). Add an icon, a label or a pattern._`,
    );
  }
  for (const row of rows) {
    lines.push(`#### ${row.title}`);
    lines.push(previewImage(row.title, row.fg, row.bg, font.sizePx, font.weight));
    lines.push(
      `${row.description} WCAG **${formatRatio(row.report.ratio)}** · APCA Lc **${formatLc(row.report.lc)}** · ${DISTINCTNESS_LABEL[row.distinct]}.`,
    );
  }
  lines.push(
    `---\n_Simulation: Machado, Oliveira and Fernandes (2009), full severity. Real vision differs from person to person._`,
  );

  const context = { foreground: colors.foreground, background: colors.background };
  const repick = (pick: PickTarget) => () =>
    pickAgain(pick, context, "vision").catch((error) => showFailureToast(error));
  const report = [
    `Color blindness check: ${toHex(fg)} on ${toHex(bg)} (${font.sizePx}px · ${font.weight}, ${target})`,
    ...rows.map(
      (row) =>
        `${row.title}: ${toHex(row.fg)} on ${toHex(row.bg)} — ${formatRatio(row.report.ratio)}, Lc ${formatLc(row.report.lc)} ${row.pass ? "✓" : "✗"} · ${DISTINCTNESS_LABEL[row.distinct]}`,
    ),
  ].join("\n");

  return (
    <Detail
      markdown={lines.join("\n\n")}
      metadata={
        <Detail.Metadata>
          {rows.map((row) => (
            <Detail.Metadata.TagList key={row.vision} title={row.title}>
              <Detail.Metadata.TagList.Item
                text={formatRatio(row.report.ratio)}
                color={row.pass ? Color.Green : Color.Red}
                icon={row.pass ? Icon.CheckCircle : Icon.XMarkCircle}
              />
              <Detail.Metadata.TagList.Item
                text={DISTINCTNESS_LABEL[row.distinct]}
                color={row.distinct === "distinct" ? Color.SecondaryText : Color.Orange}
              />
            </Detail.Metadata.TagList>
          ))}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Target" text={`${target} · ${font.sizePx}px · ${font.weight}`} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title="Check Contrast and Fixes"
              icon={Icon.Eye}
              onAction={() => push(<ContrastResult foreground={colors.foreground} background={colors.background} />)}
            />
            <Action.CopyToClipboard
              icon={Icon.Clipboard}
              title="Copy Report"
              content={report}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Pick">
            <Action
              title="Pick Text Color"
              icon={Icon.EyeDropper}
              shortcut={{ modifiers: ["cmd"], key: "f" }}
              onAction={repick("foreground")}
            />
            <Action
              title="Pick Background Color"
              icon={Icon.EyeDropper}
              shortcut={{ modifiers: ["cmd"], key: "b" }}
              onAction={repick("background")}
            />
            <Action
              title="Pick Both Colors"
              icon={Icon.EyeDropper}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
              onAction={repick("both")}
            />
            <Action
              title="Swap Colors"
              icon={Icon.Switch}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={() => setColors({ foreground: colors.background, background: colors.foreground })}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Copy Simulated Colors">
            {rows
              .filter((row) => row.vision !== "normal")
              .map((row) => (
                <Action.CopyToClipboard
                  icon={Icon.Clipboard}
                  key={row.vision}
                  title={`Copy ${row.title} Colors`}
                  content={`${toHex(row.fg)} on ${toHex(row.bg)}`}
                />
              ))}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
