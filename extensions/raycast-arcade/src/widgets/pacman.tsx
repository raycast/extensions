import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

import { bestScore, keepBest } from "../lib/best";
import {
  type Direction,
  type Pacman,
  TICK_MS,
  newPacman,
  pacmanFrame,
  revivePacman,
  serialisePacman,
  stepPacman,
  togglePacman,
  turn,
} from "../lib/pacman";
import { useSavedGame } from "../lib/saved";

const directions: {
  direction: Direction;
  title: string;
  icon: Icon;
  key: "arrowUp" | "arrowDown" | "arrowLeft" | "arrowRight";
}[] = [
  { direction: "up", title: "Up", icon: Icon.ArrowUp, key: "arrowUp" },
  { direction: "down", title: "Down", icon: Icon.ArrowDown, key: "arrowDown" },
  { direction: "left", title: "Left", icon: Icon.ArrowLeft, key: "arrowLeft" },
  { direction: "right", title: "Right", icon: Icon.ArrowRight, key: "arrowRight" },
];

export default function PacmanWidget() {
  const [game, setGame] = useSavedGame(
    "pacman",
    () => newPacman(),
    (game): Pacman => ({ ...game, status: "paused" }),
    revivePacman,
    serialisePacman,
  );
  const [best, setBest] = useState(() => bestScore("pacman"));
  useEffect(() => {
    if (game.status !== "playing") return;
    const timer = setInterval(() => setGame((current) => stepPacman(current)), TICK_MS);
    return () => clearInterval(timer);
  }, [game.status]);
  useEffect(() => {
    if (game.status === "over") setBest(keepBest("pacman", game.score));
  }, [game.status, game.score]);
  const toggle = () => setGame((current) => togglePacman(current));
  const lives = "●".repeat(game.lives);
  const title =
    game.status === "over"
      ? `Game over · ${game.score}`
      : game.status === "ready"
        ? "Pac-Man"
        : `${game.score} · ${lives}`;
  const line =
    game.status === "ready"
      ? "⌥ and an arrow key to start"
      : game.status === "paused"
        ? "Paused · Enter to resume"
        : game.status === "over"
          ? `Best ${best} · Enter to go again`
          : `Level ${game.level} · best ${best}`;
  return (
    <Widget.Media
      isLoading={false}
      media={{
        title,
        artist: line,
        artwork: pacmanFrame(game),
        position: 0,
        observedAt: Date.now(),
        isPlaying: game.status === "playing",
      }}
      onTogglePlayback={toggle}
      actions={
        <ActionPanel>
          <Action
            title={game.status === "over" ? "Play Again" : game.status === "playing" ? "Pause" : "Start"}
            icon={game.status === "playing" ? Icon.Pause : Icon.Play}
            onAction={toggle}
          />
          <ActionPanel.Section>
            {directions.map(({ direction, title, icon, key }) => (
              <Action
                key={direction}
                title={title}
                icon={icon}
                shortcut={{ modifiers: ["opt"], key }}
                onAction={() => setGame((current) => turn(current, direction))}
              />
            ))}
          </ActionPanel.Section>
          <Action title="New Game" icon={Icon.ArrowCounterClockwise} onAction={() => setGame(newPacman())} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Pac-Man" subtitle="⌥ and an arrow key to start" />
    </Widget.Media>
  );
}
