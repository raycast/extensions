import { showHUD, showToast, Toast } from "@raycast/api";
import { connectRoon, type Roon } from "./roon";
import { refreshMenuBar, showFailure } from "./run";
import { saveLast, store, turn } from "./store";

// Roon only lists an extension for approval while it is connected. A widget is stopped seconds after
// Raycast hides, so this command stays connected while you switch to Roon and enable it.
export default async function Connect() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Waiting for Roon",
    message: "Roon Settings > Extensions > Enable",
  });
  try {
    const connected = await waitForRoon();
    await toast.hide();
    await showHUD(connected ? "Connected to Roon" : "Roon did not respond. Run Connect to Roon again.");
    if (connected) await refreshMenuBar();
  } catch (error) {
    await showFailure(error);
  }
}

function waitForRoon() {
  return new Promise<boolean>((resolve, reject) => {
    let disconnect: (() => void) | undefined;
    const finish = (result: boolean) => {
      clearTimeout(timeout);
      // Let the token reach LocalStorage before the command exits.
      setTimeout(() => {
        disconnect?.();
        resolve(result);
      }, 500);
    };
    const timeout = setTimeout(() => finish(false), 180_000);
    const onChange = (roon: Roon | undefined) => {
      if (!roon) return;
      saveLast({ zones: roon.zones, at: Date.now() });
      finish(true);
    };
    connectRoon({ store, turn, onChange }).then(
      (stop) => (disconnect = stop),
      (error) => {
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}
