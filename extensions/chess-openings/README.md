# Chess Openings

Quickly search chess openings in Raycast by **ECO code, name, or moves**, and step through each line on an interactive board.

## Search

| Input | Meaning |
|---|---|
| `B90` | Exact ECO code |
| `B` / `B9` | ECO volume / prefix (**uppercase**) |
| `najdorf` / `sicilian` | Opening name (fuzzy matching supported) |
| `1.e4 c5 2.Nf3` / `e4 e5 Nf3 Nc6 Bb5` | Moves (pawn letters lowercase; piece letters uppercase): shows the opening you have already reached, then its continuations |

Use the dropdown in the search bar to filter by ECO volume (A–E).

## Interactive Board

Select an opening to preview the final position on the right. Press `↵` to open the full-screen move viewer:

| Shortcut | Action |
|---|---|
| `→` / `←` | Next / previous move |
| `⌘←` / `⌘→` | Go to start / end |
| `⌘F` | Flip board |
| `⌘L` | Analyze the current position on Lichess |
| `⌘C` / `⌘⇧C` / `⌥⌘C` | Copy PGN / FEN / opening name |

## Preferences

* **Board Theme**: Classic Brown, Green, Blue, or Gray.
* **Default Orientation**: White's or Black's perspective.

## Data & Credits

* Opening data: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0), stored in `assets/eco/*.tsv`.
* Piece set: Sahne by BarioIsCoding (MIT), inlined by `scripts/gen-pieces.mjs`. See `assets/pieces/sahne/`.
