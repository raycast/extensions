import { Action, ActionPanel, Color, Detail, Icon, environment, Keyboard } from "@raycast/api";
import { useMemo, useState } from "react";
import { boardMarkdown } from "./chess/board-svg";
import { buildPositions, plyLabel } from "./chess/replay";
import type { BoardTheme, Opening, Orientation } from "./types";
import { mod } from "./shortcuts";

interface Props {
  opening: Opening;
  theme: BoardTheme;
  orientation: Orientation;
}

const lichessFen = (fen: string) => `https://lichess.org/analysis/${fen.replace(/ /g, "_")}`;

/**
 * Split a Lichess name into short parts so each fits on one metadata row
 * ("Queen's Pawn Game: Accelerated London System, Steinitz Countergambit" ->
 * ["Queen's Pawn Game", "Accelerated London System", "Steinitz Countergambit"]).
 */
function splitName(name: string): string[] {
  const [family, ...rest] = name.split(": ");
  return [family, ...rest.join(": ").split(", ")].filter(Boolean);
}

/** Full-screen move viewer: step through an opening with keyboard shortcuts. */
export default function OpeningDetail({ opening, theme, orientation: initialOrientation }: Props) {
  const positions = useMemo(() => buildPositions(opening.moves), [opening]);
  const last = positions.length - 1;
  const [ply, setPly] = useState(last);
  const [orientation, setOrientation] = useState<Orientation>(initialOrientation);

  const pos = positions[ply];
  const go = (n: number) => setPly(Math.max(0, Math.min(last, n)));
  const dark = environment.appearance === "dark";

  // The left pane shows only the board; all info lives in the metadata on the right.
  // Keep the board small enough to fit the pane without scrolling.
  const markdown = boardMarkdown(pos, { theme, orientation, dark, pixels: 300 });

  const nameParts = splitName(opening.name);

  return (
    <Detail
      navigationTitle={`${opening.eco} · ${opening.name}`}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="ECO">
            <Detail.Metadata.TagList.Item text={opening.eco} color={Color.Blue} />
          </Detail.Metadata.TagList>
          {nameParts.map((part, i) => (
            <Detail.Metadata.Label
              key={i}
              title={i === 0 ? "Opening" : i === 1 ? "Variation" : "Sub-variation"}
              text={part}
            />
          ))}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Current Move" text={plyLabel(opening.moves, ply)} />
          <Detail.Metadata.Label title="Progress" text={`${ply} / ${last}`} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Playback">
            <Action
              title="Next Move"
              icon={Icon.ArrowRight}
              shortcut={{ modifiers: [], key: "arrowRight" }}
              onAction={() => go(ply + 1)}
            />
            <Action
              title="Previous Move"
              icon={Icon.ArrowLeft}
              shortcut={{ modifiers: [], key: "arrowLeft" }}
              onAction={() => go(ply - 1)}
            />
            <Action
              title="Go to Start"
              icon={Icon.ArrowLeftCircle}
              shortcut={mod("arrowLeft")}
              onAction={() => go(0)}
            />
            <Action
              title="Go to End"
              icon={Icon.ArrowRightCircle}
              shortcut={mod("arrowRight")}
              onAction={() => go(last)}
            />
            <Action
              title="Flip Board"
              icon={Icon.Switch}
              shortcut={mod("f")}
              onAction={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Open & Copy">
            <Action.OpenInBrowser title="Analyze Position on Lichess" url={lichessFen(pos.fen)} shortcut={mod("l")} />
            <Action.CopyToClipboard title="Copy PGN" content={opening.pgn} shortcut={mod("c")} />
            <Action.CopyToClipboard
              title="Copy Current FEN"
              content={pos.fen}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.CopyToClipboard
              title="Copy Opening Name"
              content={opening.name}
              shortcut={Keyboard.Shortcut.Common.CopyName}
            />
            <Action.CopyToClipboard title="Copy ECO Code" content={opening.eco} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
