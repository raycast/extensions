import { Action, ActionPanel, Color, Icon, List, environment, getPreferenceValues, Keyboard } from "@raycast/api";
import { useMemo, useState } from "react";
import { boardMarkdown } from "./chess/board-svg";
import { buildPositions } from "./chess/replay";
import { loadOpenings } from "./data/loader";
import { searchOpenings } from "./data/search";
import OpeningDetail from "./opening-detail";
import type { BoardTheme, Opening, Orientation } from "./types";
import { mod } from "./shortcuts";

const CATEGORIES: Record<string, string> = {
  A: "A · Flank & Irregular Openings",
  B: "B · Semi-Open (1.e4, not 1...e5)",
  C: "C · Open Games (1.e4 e5) & French",
  D: "D · Closed & Semi-Closed (1.d4 d5)",
  E: "E · Indian Defenses (1.d4 Nf6)",
};
const ECO_COLORS: Record<string, Color> = {
  A: Color.Orange,
  B: Color.Red,
  C: Color.Green,
  D: Color.Blue,
  E: Color.Purple,
};

interface Prefs {
  pieceStyle?: BoardTheme;
  defaultOrientation?: Orientation;
}

export default function Command() {
  const prefs = getPreferenceValues<Prefs>();
  const theme = prefs.pieceStyle ?? "brown";
  const orientation = prefs.defaultOrientation ?? "white";
  const dark = environment.appearance === "dark";

  const openings = useMemo(() => loadOpenings(), []);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const results = useMemo(() => searchOpenings(openings, query, { category }), [openings, query, category]);

  return (
    <List
      isShowingDetail
      filtering={false}
      onSearchTextChange={setQuery}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder="Search by ECO (B90), name (Najdorf), or moves (1.e4 c5)"
      searchBarAccessory={
        <List.Dropdown tooltip="ECO Volume" value={category} onChange={setCategory}>
          <List.Dropdown.Item title="All (A–E)" value="all" />
          <List.Dropdown.Section>
            {Object.entries(CATEGORIES).map(([k, v]) => (
              <List.Dropdown.Item key={k} title={v} value={k} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No Matching Openings"
        description="Try an ECO code (B90), an opening name, or moves (1.e4 c5)"
      />
      {results.map((o) => (
        <OpeningItem
          key={o.id}
          opening={o}
          selected={String(o.id) === selectedId}
          theme={theme}
          orientation={orientation}
          dark={dark}
        />
      ))}
    </List>
  );
}

interface ItemProps {
  opening: Opening;
  theme: BoardTheme;
  orientation: Orientation;
  dark: boolean;
}

function OpeningItem({ opening: o, selected, theme, orientation, dark }: ItemProps & { selected: boolean }) {
  return (
    <List.Item
      id={String(o.id)}
      title={o.name}
      keywords={[o.eco]}
      accessories={[{ tag: { value: o.eco, color: ECO_COLORS[o.eco[0]] } }]}
      // Only the selected item renders its board preview, to keep the list fast
      detail={selected ? <ItemDetail opening={o} theme={theme} orientation={orientation} dark={dark} /> : undefined}
      actions={
        <ActionPanel>
          <Action.Push
            title="Open Interactive Board"
            icon={Icon.Eye}
            target={<OpeningDetail opening={o} theme={theme} orientation={orientation} />}
          />
          <Action.CopyToClipboard title="Copy PGN" content={o.pgn} shortcut={mod("c")} />
          <Action.CopyToClipboard
            title="Copy Opening Name"
            content={o.name}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
          <Action.CopyToClipboard title="Copy ECO Code" content={o.eco} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action.OpenInBrowser
            title="Analyze on Lichess"
            url={`https://lichess.org/analysis/pgn/${o.moves.join("_")}`}
            shortcut={mod("l")}
          />
        </ActionPanel>
      }
    />
  );
}

/** Escape "N." so Markdown does not treat the PGN as an ordered list (rendered in accent color). */
const escapeMd = (text: string) => text.replace(/(\d+)\./g, "$1\\.");

/**
 * List preview: opening name as a large title above the full board, nothing else.
 * No metadata block, so the board never gets clipped; the board is kept small enough
 * to fit the pane even when the title wraps onto two lines.
 */
function ItemDetail({ opening: o, theme, orientation, dark }: ItemProps) {
  const positions = useMemo(() => buildPositions(o.moves), [o]);
  const pos = positions[positions.length - 1];
  const board = boardMarkdown(pos, { theme, orientation, dark, pixels: 260 });
  return <List.Item.Detail markdown={`## ${o.name}\n\n${escapeMd(o.pgn)}\n\n${board}`} />;
}
