import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useEffect, useState } from "react";

import { bestScore, keepBest } from "../lib/best";
import { type Flappy, TICK_MS, flap, flappyFrame, newFlappy, stepFlappy } from "../lib/flappy";
import { useSavedGame } from "../lib/saved";

export default function FlappyWidget() {
  // A game in flight is restored hanging in the air, ready for the next flap.
  const [game, setGame] = useSavedGame("flappy", newFlappy, (game): Flappy => ({ ...game, status: "ready" }));
  const [best, setBest] = useState(() => bestScore("flappy"));
  // The game runs here, ten frames a second, each frame a new picture for the card.
  useEffect(() => {
    if (game.status !== "playing") return;
    const timer = setInterval(() => setGame((current) => stepFlappy(current)), TICK_MS);
    return () => clearInterval(timer);
  }, [game.status]);
  useEffect(() => {
    if (game.status === "over") setBest(keepBest("flappy", game.score));
  }, [game.status, game.score]);
  const press = () => setGame((current) => flap(current));
  return (
    <Widget.Media
      isLoading={false}
      media={{
        title:
          game.status === "ready"
            ? game.tick
              ? `Score ${game.score}`
              : "Flappy"
            : game.status === "over"
              ? `Game over · ${game.score}`
              : `Score ${game.score}`,
        artist:
          game.status === "ready"
            ? game.tick
              ? "Paused · Enter flaps"
              : "Enter or the play button flaps"
            : game.status === "over"
              ? `Best ${best} · Enter to go again`
              : `Best ${best}`,
        artwork: flappyFrame(game),
        position: 0,
        observedAt: Date.now(),
        isPlaying: game.status === "playing",
      }}
      onTogglePlayback={press}
      actions={
        <ActionPanel>
          <Action title={game.status === "over" ? "Play Again" : "Flap"} icon={Icon.ArrowUp} onAction={press} />
          <Action title="New Game" icon={Icon.ArrowCounterClockwise} onAction={() => setGame(newFlappy())} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Flappy" subtitle="Enter flaps" />
    </Widget.Media>
  );
}
