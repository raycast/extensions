import { Action, ActionPanel, Color, Detail, Icon, Keyboard, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useMemo, useState } from "react";
import { parseColor, resolvePair, toHex, toOklchString } from "../lib/color";
import { formatRatio } from "../lib/contrast";
import { pickAgain } from "../lib/launch";
import { LEVEL_LABEL, PairLevel } from "../lib/matrix";
import { PaletteFormat, formatPalette, generatePalette, innerPairs, paletteName, textSteps } from "../lib/palette";
import { paletteImage } from "../lib/preview";
import ContrastResult from "./ContrastResult";
import GeneratorForm from "./GeneratorForm";

type Props = { color: string; name?: string };

const FORMATS: { format: PaletteFormat; title: string }[] = [
  { format: "theme", title: "Copy Tailwind v4 @theme" },
  { format: "css", title: "Copy CSS Variables" },
  { format: "json", title: "Copy JSON" },
  { format: "tailwind3", title: "Copy Tailwind v3 Config" },
];

const LEVEL_COLOR: Record<PairLevel, Color> = {
  aaa: Color.Green,
  aa: Color.Green,
  aaLarge: Color.Yellow,
  fail: Color.Red,
};

/** A 50–950 palette built around one color, with the contrast of each step on white and black. */
export default function PaletteGenerator(props: Props) {
  const { push } = useNavigation();
  const [input, setInput] = useState({ color: props.color, name: paletteName(props.name) });

  const swatches = useMemo(() => {
    const parsed = parseColor(input.color);
    if (!parsed) return undefined;
    const { fg } = resolvePair(parsed, { r: 1, g: 1, b: 1, alpha: 1, input: "#fff" });
    return generatePalette(fg);
  }, [input.color]);

  if (!swatches) return <Detail markdown="This color is not valid. Run the command again with a color." />;

  const name = input.name;
  const steps = textSteps(swatches);
  const pairs = innerPairs(swatches);
  const base = swatches.find((s) => s.base);
  const hexOf = (step: number) => toHex(swatches.find((s) => s.step === step)!.rgb);

  const lines: string[] = [];
  lines.push(`### ${name} — from \`${base ? toHex(base.rgb) : input.color}\``);
  lines.push(paletteImage(swatches));
  lines.push(
    `The numbers are the WCAG ratio on **white** (top) and on **black** (bottom). Your color is step **${base?.step}**.`,
  );
  lines.push(`### Accessible use`);
  const guide: string[] = [];
  if (steps.onWhite) guide.push(`- Text on white: **${name}-${steps.onWhite}** or darker (AA).`);
  if (steps.onBlack) guide.push(`- Text on black: **${name}-${steps.onBlack}** or lighter (AA).`);
  for (const pair of pairs) {
    guide.push(`- **${name}-${pair.text}** on **${name}-${pair.background}**: ${formatRatio(pair.ratio)}.`);
  }
  guide.push(`- Borders and icons need 3:1 (WCAG 1.4.11). Check the ratios above.`);
  lines.push(guide.join("\n"));
  lines.push(`### Steps`);
  lines.push(`| Step | HEX | OKLCH | On white | On black |`, `| --- | --- | --- | --- | --- |`);
  for (const s of swatches) {
    lines.push(
      `| ${s.step}${s.base ? " (base)" : ""} | \`${toHex(s.rgb)}\` | \`${toOklchString(s.rgb)}\` | ${formatRatio(s.onWhite)} ${LEVEL_LABEL[s.whiteLevel]} | ${formatRatio(s.onBlack)} ${LEVEL_LABEL[s.blackLevel]} |`,
    );
  }

  return (
    <Detail
      markdown={lines.join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Name" text={name} />
          {base && (
            <Detail.Metadata.Label
              title="Base"
              text={`${toHex(base.rgb)} · step ${base.step}`}
              icon={{ source: Icon.CircleFilled, tintColor: toHex(base.rgb) }}
            />
          )}
          <Detail.Metadata.Separator />
          {swatches.map((s) => (
            <Detail.Metadata.TagList key={s.step} title={`${s.step} · ${toHex(s.rgb)}`}>
              <Detail.Metadata.TagList.Item text={`W ${LEVEL_LABEL[s.whiteLevel]}`} color={LEVEL_COLOR[s.whiteLevel]} />
              <Detail.Metadata.TagList.Item text={`B ${LEVEL_LABEL[s.blackLevel]}`} color={LEVEL_COLOR[s.blackLevel]} />
            </Detail.Metadata.TagList>
          ))}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {FORMATS.map(({ format, title }, i) => (
              <Action.CopyToClipboard
                key={format}
                title={title}
                content={formatPalette(swatches, name, format)}
                shortcut={{ modifiers: ["cmd"], key: String(i + 1) as Keyboard.KeyEquivalent }}
              />
            ))}
            <ActionPanel.Submenu title="Copy Step" icon={Icon.Clipboard} shortcut={{ modifiers: ["cmd"], key: "l" }}>
              {swatches.map((s) => (
                <Action.CopyToClipboard
                  key={s.step}
                  title={`${name}-${s.step} · ${toHex(s.rgb)}`}
                  content={toHex(s.rgb)}
                  icon={{ source: Icon.CircleFilled, tintColor: toHex(s.rgb) }}
                />
              ))}
            </ActionPanel.Submenu>
          </ActionPanel.Section>
          <ActionPanel.Section title="Check">
            <ActionPanel.Submenu title="Check Step on White" icon={Icon.Eye}>
              {swatches.map((s) => (
                <Action
                  key={s.step}
                  title={`${name}-${s.step} · ${formatRatio(s.onWhite)}`}
                  icon={{ source: Icon.CircleFilled, tintColor: toHex(s.rgb) }}
                  onAction={() => push(<ContrastResult foreground={toHex(s.rgb)} background="#ffffff" />)}
                />
              ))}
            </ActionPanel.Submenu>
            <ActionPanel.Submenu title="Check Step on Black" icon={Icon.Eye}>
              {swatches.map((s) => (
                <Action
                  key={s.step}
                  title={`${name}-${s.step} · ${formatRatio(s.onBlack)}`}
                  icon={{ source: Icon.CircleFilled, tintColor: toHex(s.rgb) }}
                  onAction={() => push(<ContrastResult foreground={toHex(s.rgb)} background="#000000" />)}
                />
              ))}
            </ActionPanel.Submenu>
            {pairs.map((pair) => (
              <Action
                key={`${pair.text}-${pair.background}`}
                title={`Check ${pair.text} on ${pair.background}`}
                icon={Icon.Eye}
                onAction={() =>
                  push(<ContrastResult foreground={hexOf(pair.text)} background={hexOf(pair.background)} />)
                }
              />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section title="Base Color">
            <Action
              title="Pick Base Color"
              icon={Icon.EyeDropper}
              shortcut={{ modifiers: ["cmd"], key: "f" }}
              onAction={() =>
                pickAgain("foreground", { foreground: input.color }, "palette").catch((error) =>
                  showFailureToast(error),
                )
              }
            />
            <Action
              title="Edit Color and Name"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={() =>
                push(
                  <GeneratorForm
                    color={input.color}
                    name={name}
                    navigationTitle="Edit Palette"
                    onSubmit={(values) => setInput({ color: values.color, name: paletteName(values.name) })}
                  />,
                )
              }
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
