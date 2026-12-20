import { Alert, Icon, PopToRootType, Toast, confirmAlert, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ApiError } from "../api/client";
import { startTimer } from "../api/zerometro";
import { refreshMenuBar } from "./menu-bar";

interface Game {
  gameId: number;
  name: string;
}

/** Liga o timer do jogo (perguntando antes de trocar, se outro estiver rodando) e fecha o Raycast. */
export async function startGame(game: Game) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Starting the timer for ${game.name}…` });
  try {
    const result = await startOrReplace(game);
    if (!result) {
      await toast.hide();
      return;
    }
    await refreshMenuBar();
    const message = result.alreadyRunning ? `${game.name} was already running` : `▶︎ ${game.name}`;
    await showHUD(message, { popToRootType: PopToRootType.Immediate });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't start the timer" });
  }
}

/** Liga o timer; se outro jogo estiver rodando, pergunta antes de trocar (undefined = desistiu). */
async function startOrReplace(game: Game) {
  try {
    return await startTimer(game.gameId);
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "timer_active")) throw error;
    const confirmed = await confirmAlert({
      title: "A timer is already running",
      message: `${error.message}\n\nEnd the current session and start ${game.name}?`,
      icon: Icon.Clock,
      primaryAction: { title: "Switch Game", style: Alert.ActionStyle.Default },
      dismissAction: { title: "Cancel" },
    });
    return confirmed ? startTimer(game.gameId, true) : undefined;
  }
}
