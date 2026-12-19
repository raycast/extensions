import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

import { bestScore, keepBest } from "../lib/best";
import { useSavedGame } from "../lib/saved";
import { type Direction, type Snake, TICK_MS, newSnake, snakeFrame, stepSnake, toggleSnake, turn } from "../lib/snake";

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

export default function SnakeWidget() {
  const [game, setGame] = useSavedGame(
    "snake",
    () => newSnake(),
    (game): Snake => ({ ...game, status: "paused" }),
  );
  const [best, setBest] = useState(() => bestScore("snake"));
  // The game runs here, five steps a second, each step a new picture for the card.
  useEffect(() => {
    if (game.status !== "playing") return;
    const timer = setInterval(() => setGame((current) => stepSnake(current)), TICK_MS);
    return () => clearInterval(timer);
  }, [game.status]);
  useEffect(() => {
    if (game.status === "over" || game.status === "won") setBest(keepBest("snake", game.score));
  }, [game.status, game.score]);
  const toggle = () => setGame((current) => toggleSnake(current));
  const line =
    game.status === "ready"
      ? "⌥ and an arrow key to start"
      : game.status === "paused"
        ? "Paused · Enter to resume"
        : game.status === "over" || game.status === "won"
          ? `Best ${best} · Enter to go again`
          : `Best ${best} · ⌥ arrows to steer`;
  return (
    <Widget.Media
      isLoading={false}
      media={{
        title:
          game.status === "over"
            ? `Game over · ${game.score}`
            : game.status === "won"
              ? `You win · ${game.score}`
              : game.status === "ready"
                ? "Snake"
                : `Score ${game.score}`,
        artist: line,
        artwork: snakeFrame(game),
        position: 0,
        observedAt: Date.now(),
        isPlaying: game.status === "playing",
      }}
      onTogglePlayback={toggle}
      actions={
        <ActionPanel>
          <Action
            title={
              game.status === "over" || game.status === "won"
                ? "Play Again"
                : game.status === "playing"
                  ? "Pause"
                  : "Start"
            }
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
          <Action title="New Game" icon={Icon.ArrowCounterClockwise} onAction={() => setGame(newSnake())} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Snake" subtitle="⌥ and an arrow key to start" />
    </Widget.Media>
  );
}
