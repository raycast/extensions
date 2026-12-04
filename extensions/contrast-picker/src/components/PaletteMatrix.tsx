import { Action, ActionPanel, Color, Detail, Icon, Keyboard, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { RGB, nearestTailwind, toHex } from "../lib/color";
import { formatLc, formatRatio } from "../lib/contrast";
import { VISIONS, Vision, simulate } from "../lib/cvd";
import { pickForMatrix } from "../lib/launch";
import { LEVEL_LABEL, MAX_COLORS, MatrixCell, buildMatrix, levelCounts, rankedPairs, solidColor } from "../lib/matrix";
import { savePalette } from "../lib/palette-store";
import { matrixImage } from "../lib/preview";
import ContrastResult from "./ContrastResult";
import PaletteForm from "./PaletteForm";

type Props = { colors: string[] };

const BEST_PAIRS = 12;

/** A grid of every text and background pair in a palette, with the WCAG level of each pair. */
export default function PaletteMatrix(props: Props) {
  const { push } = useNavigation();
  const [colors, setColorsState] = useState(props.colors);
  const [vision, setVision] = useState<Vision>("normal");

  // Remember every palette that opens here (typed, picked or from the clipboard) for the next launch.
  usePromise(savePalette, [props.colors], {
    onError: (error) => {
      showFailureToast(error, { title: "Could not save the palette" });
    },
  });

  /** Changes the palette only after it is saved. */
  async function setColors(next: string[]) {
    try {
      await savePalette(next);
      setColorsState(next);
    } catch (error) {
      await showFailureToast(error, { title: "Could not save the palette" });
    }
  }

  const result = useMemo(() => {
    const solid = colors.map(solidColor).filter((rgb): rgb is RGB => rgb !== undefined);
    const seen = solid.map((rgb) => simulate(rgb, vision));
    const cells = buildMatrix(seen);
    return { solid, seen, cells, pairs: rankedPairs(cells), counts: levelCounts(cells) };
  }, [colors, vision]);

  const { solid, seen, cells, pairs, counts } = result;
  const total = pairs.length;
  const hex = (i: number) => toHex(solid[i]);
  const visionTitle = VISIONS.find((item) => item.vision === vision)?.title ?? "Normal Vision";
  const passing = pairs.filter((pair) => pair.level === "aa" || pair.level === "aaa");

  const lines: string[] = [];
  lines.push(matrixImage(seen, cells, vision));
  lines.push(
    `**${counts.aa + counts.aaa} of ${total}** pairs pass WCAG AA for normal text (**${counts.aaa}** reach AAA). **${counts.aaLarge}** pass only for large text. Rows are text, columns are background.`,
  );
  if (vision !== "normal") lines.push(`_Shown as seen with **${visionTitle}**._`);
  lines.push(`### Colors`);
  lines.push(`| # | Color | Tailwind |`, `| --- | --- | --- |`);
  solid.forEach((rgb, i) => {
    const tailwind = nearestTailwind(rgb);
    lines.push(`| ${i + 1} | \`${toHex(rgb)}\` | ${tailwind.exact ? "" : "≈ "}${tailwind.name} |`);
  });
  if (passing.length > 0) {
    lines.push(`### Best pairs`);
    lines.push(`| Text | Background | WCAG | APCA Lc | Level |`, `| --- | --- | --- | --- | --- |`);
    for (const pair of passing.slice(0, BEST_PAIRS)) {
      lines.push(
        `| ${pair.text + 1} \`${hex(pair.text)}\` | ${pair.background + 1} \`${hex(pair.background)}\` | ${formatRatio(pair.ratio)} | ${formatLc(pair.lc)} | ${LEVEL_LABEL[pair.level]} |`,
      );
    }
    if (passing.length > BEST_PAIRS) lines.push(`_${passing.length - BEST_PAIRS} more. Press ⌘⇧C to copy all._`);
  } else {
    lines.push(`**No pair passes AA for normal text.** Add a darker or lighter color.`);
  }

  const pairTitle = (pair: MatrixCell) =>
    `${pair.text + 1} on ${pair.background + 1} · ${hex(pair.text)} on ${hex(pair.background)} · ${formatRatio(pair.ratio)} ${LEVEL_LABEL[pair.level]}`;
  const passingReport = [
    `Palette pairs that pass WCAG AA (${visionTitle}):`,
    ...passing.map(
      (pair) =>
        `${hex(pair.text)} on ${hex(pair.background)} — ${formatRatio(pair.ratio)} ${LEVEL_LABEL[pair.level]}, APCA Lc ${formatLc(pair.lc)}`,
    ),
  ].join("\n");
  const markdownTable = [
    `| Text \\ Background | ${solid.map((_, j) => hex(j)).join(" | ")} |`,
    `| --- | ${solid.map(() => "---").join(" | ")} |`,
    ...cells.map(
      (row, i) =>
        `| ${hex(i)} | ${row.map((cell) => (cell ? `${formatRatio(cell.ratio)} ${LEVEL_LABEL[cell.level]}` : "—")).join(" | ")} |`,
    ),
  ].join("\n");

  return (
    <Detail
      markdown={lines.join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Pairs">
            <Detail.Metadata.TagList.Item text={`${counts.aaa} AAA`} color={Color.Green} />
            <Detail.Metadata.TagList.Item text={`${counts.aa} AA`} color={Color.Green} />
            <Detail.Metadata.TagList.Item text={`${counts.aaLarge} Large`} color={Color.Yellow} />
            <Detail.Metadata.TagList.Item text={`${counts.fail} Fail`} color={Color.Red} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Vision" text={visionTitle} />
          <Detail.Metadata.Separator />
          {solid.map((rgb, i) => (
            <Detail.Metadata.Label
              key={`${i}-${toHex(rgb)}`}
              title={`Color ${i + 1}`}
              text={toHex(rgb)}
              icon={{ source: Icon.CircleFilled, tintColor: toHex(rgb) }}
            />
          ))}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <ActionPanel.Submenu title="Check Pair" icon={Icon.Eye} shortcut={Keyboard.Shortcut.Common.Open}>
              {pairs.map((pair) => (
                <Action
                  key={`${pair.text}-${pair.background}`}
                  title={pairTitle(pair)}
                  icon={{ source: Icon.CircleFilled, tintColor: hex(pair.text) }}
                  onAction={() =>
                    push(<ContrastResult foreground={hex(pair.text)} background={hex(pair.background)} />)
                  }
                />
              ))}
            </ActionPanel.Submenu>
            <Action.CopyToClipboard
              icon={Icon.Clipboard}
              title="Copy Passing Pairs"
              content={passingReport}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Palette">
            {colors.length < MAX_COLORS && (
              <Action
                title="Pick Color from Screen"
                icon={Icon.EyeDropper}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={() => pickForMatrix(colors).catch((error) => showFailureToast(error))}
              />
            )}
            {colors.length < MAX_COLORS && (
              <Action
                title="Pick Colors Until Escape"
                icon={Icon.EyeDropper}
                shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
                onAction={() => pickForMatrix(colors, true).catch((error) => showFailureToast(error))}
              />
            )}
            <Action
              title="Edit Colors"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={() =>
                push(<PaletteForm colors={colors} navigationTitle="Edit Colors" onSubmit={(next) => setColors(next)} />)
              }
            />
            {colors.length > 2 && (
              <ActionPanel.Submenu title="Remove Color" icon={Icon.Trash} shortcut={Keyboard.Shortcut.Common.Remove}>
                {colors.map((color, i) => (
                  <Action
                    key={`${i}-${color}`}
                    title={`${i + 1} · ${hex(i)}`}
                    icon={{ source: Icon.CircleFilled, tintColor: hex(i) }}
                    onAction={() => setColors(colors.filter((_, index) => index !== i))}
                  />
                ))}
              </ActionPanel.Submenu>
            )}
            <ActionPanel.Submenu
              title="Simulate Color Blindness"
              icon={Icon.EyeDisabled}
              shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
            >
              {VISIONS.map((item) => (
                <Action
                  key={item.vision}
                  title={item.title}
                  icon={item.vision === vision ? Icon.Checkmark : undefined}
                  onAction={() => setVision(item.vision)}
                />
              ))}
            </ActionPanel.Submenu>
          </ActionPanel.Section>
          <ActionPanel.Section title="Copy">
            <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Matrix as Markdown" content={markdownTable} />
            <Action.CopyToClipboard icon={Icon.Clipboard} title="Copy Colors" content={solid.map(toHex).join("\n")} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
