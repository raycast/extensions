import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

import { bestScore, keepBest } from "../lib/best";
import { useSavedGame } from "../lib/saved";
import {
  type Tetris,
  gravityMs,
  hardDrop,
  move,
  newTetris,
  rotate,
  softDrop,
  stepTetris,
  tetrisFrame,
  toggleTetris,
} from "../lib/tetris";

export default function TetrisWidget() {
  const [game, setGame] = useSavedGame(
    "tetris",
    () => newTetris(),
    (game): Tetris => ({ ...game, status: "paused" }),
  );
  const [best, setBest] = useState(() => bestScore("tetris"));
  // Gravity runs here, one row per interval for the level; every change is a new picture for the card.
  useEffect(() => {
    if (game.status !== "playing") return;
    const timer = setInterval(() => setGame((current) => stepTetris(current)), gravityMs(game.level));
    return () => clearInterval(timer);
  }, [game.status, game.level]);
  useEffect(() => {
    if (game.status === "over") setBest(keepBest("tetris", game.score));
  }, [game.status, game.score]);
  const toggle = () => setGame((current) => toggleTetris(current));
  const title =
    game.status === "over"
      ? `Game over · ${game.score}`
      : game.status === "ready"
        ? "Tetris"
        : `${game.score} · level ${game.level}`;
  const line =
    game.status === "ready"
      ? "⌥ arrows or ↩ to start"
      : game.status === "paused"
        ? "Paused · Enter to resume"
        : game.status === "over"
          ? `Best ${best} · Enter to go again`
          : `${game.lines} lines · best ${best}`;
  return (
    <Widget.Media
      isLoading={false}
      media={{
        title,
        artist: line,
        artwork: tetrisFrame(game),
        position: 0,
        observedAt: Date.now(),
        isPlaying: game.status === "playing",
      }}
      onTogglePlayback={toggle}
      actions={
        <ActionPanel>
          <Action
            title={
              game.status === "over"
                ? "Play Again"
                : game.status === "playing"
                  ? "Drop"
                  : game.status === "paused"
                    ? "Resume"
                    : "Start"
            }
            icon={game.status === "playing" ? Icon.ArrowDownCircle : Icon.Play}
            onAction={() =>
              setGame((current) => (current.status === "playing" ? hardDrop(current) : toggleTetris(current)))
            }
          />
          <ActionPanel.Section>
            <Action
              title="Left"
              icon={Icon.ArrowLeft}
              shortcut={{ modifiers: ["opt"], key: "arrowLeft" }}
              onAction={() => setGame((current) => move(current, -1))}
            />
            <Action
              title="Right"
              icon={Icon.ArrowRight}
              shortcut={{ modifiers: ["opt"], key: "arrowRight" }}
              onAction={() => setGame((current) => move(current, 1))}
            />
            <Action
              title="Rotate"
              icon={Icon.RotateClockwise}
              shortcut={{ modifiers: ["opt"], key: "arrowUp" }}
              onAction={() => setGame((current) => rotate(current))}
            />
            <Action
              title="Down"
              icon={Icon.ArrowDown}
              shortcut={{ modifiers: ["opt"], key: "arrowDown" }}
              onAction={() => setGame((current) => softDrop(current))}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title={game.status === "playing" ? "Pause" : "Resume"}
              icon={game.status === "playing" ? Icon.Pause : Icon.Play}
              onAction={toggle}
            />
            <Action title="New Game" icon={Icon.ArrowCounterClockwise} onAction={() => setGame(newTetris())} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Tetris" subtitle="⌥ arrows or Enter to start" />
    </Widget.Media>
  );
}
