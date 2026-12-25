import { showFailureToast } from "@raycast/utils";
import { showHUD } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  nextMuteCommand,
  readControlStatus,
  sendControl,
  sendVolumeSteps,
} from "./control";
import {
  DENON_COMMANDS,
  DenonCommand,
  DenonInput,
  DenonStatus,
} from "./format";
import { volumeMessage } from "./feedback";
import { getFavoriteInputs } from "./input-favorites";
import { getControlPreferences } from "./preferences";

import { loadMenuStatus, saveMenuStatus, refreshMenu } from "./menu-refresh";
import { createReceiverQueue, createVolumeBatch } from "./volume-batch";

type Action = DenonCommand | "toggleMute" | number;

export function useReceiver({
  menu = false,
  snapshot = false,
  callerConfirmsWrite = false,
} = {}) {
  const [status, setStatus] = useState<DenonStatus | null>(() =>
    menu ? loadMenuStatus() : null,
  );
  const [favorites, setFavorites] = useState<DenonInput[]>([]);
  const [limit, setLimit] = useState<number>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [enqueue] = useState(createReceiverQueue);

  const reportFailure = useCallback(
    (title: string, message: string, error: unknown = message) => {
      if (menu) return showHUD(`${title}: ${message}`);
      return showFailureToast(error, { title, message });
    },
    [menu],
  );

  const execute = useCallback(
    async (action?: Action) => {
      let sent = false;
      try {
        const prefs = await getControlPreferences();
        setLimit(prefs.maxSetVolume);
        const command =
          typeof action === "number"
            ? undefined
            : action === "toggleMute"
              ? await nextMuteCommand(prefs)
              : action;
        if (typeof action === "number") {
          await sendVolumeSteps(prefs, action);
          sent = true;
        } else if (command) {
          await sendControl(prefs, command);
          sent = true;
          if (command === DENON_COMMANDS.powerOn)
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        const { status, muteConfirmed } = await readControlStatus(
          prefs,
          command,
        );
        setStatus(status);
        if (menu) {
          saveMenuStatus(status);
          if (
            command === DENON_COMMANDS.volumeUp ||
            command === DENON_COMMANDS.volumeDown
          ) {
            await showHUD(volumeMessage(status.volume));
          }
        } else if (action) await refreshMenu(status);
        if (!muteConfirmed) {
          await reportFailure(
            "Receiver did not confirm the mute change",
            status.power === "standby"
              ? "Turn on the receiver first."
              : "Check the receiver and try again.",
          );
        }
        setError(null);
        return { sent, status };
      } catch (caught) {
        const message =
          caught instanceof Error
            ? caught.message
            : "Check the receiver and network.";
        if (!action || sent) {
          if (menu) saveMenuStatus(null);
          setStatus(null);
          setError(message);
        }
        if ((menu && !action) || (sent && callerConfirmsWrite))
          return { sent, status: null };
        await reportFailure(
          sent
            ? "Sent, but status unavailable"
            : action
              ? "Could not run command"
              : "Receiver unavailable",
          message,
          caught,
        );
      }
      // A failed status refresh does not undo a successful write.
      return { sent, status: null };
    },
    [menu, reportFailure, callerConfirmsWrite],
  );

  const pending = useRef(0);
  const request = useCallback(
    <T>(work: () => Promise<T>) => {
      pending.current++;
      setLoading(true);
      return enqueue(work).finally(() => {
        if (--pending.current === 0) setLoading(false);
      });
    },
    [enqueue, pending],
  );

  const [batch] = useState(() =>
    createVolumeBatch((take) => {
      void request(async () => {
        const steps = take();
        if (steps) await execute(steps);
      });
    }),
  );
  useEffect(() => batch.cancel, [batch]);

  const update = useCallback(
    (action?: Action) => request(() => execute(action)),
    [request, execute],
  );

  const load = useCallback(
    (cached: boolean) =>
      request(async () => {
        await Promise.all([
          cached ? undefined : execute(),
          getFavoriteInputs()
            .then(setFavorites)
            .catch(async (error) => {
              if (menu) setError("Could not load favorites");
              else
                await showFailureToast(error, {
                  title: "Could not load favorites",
                });
            }),
        ]);
      }),
    [request, execute, menu],
  );
  const refresh = useCallback(() => load(false), [load]);

  useEffect(() => {
    void load(snapshot);
  }, [load, snapshot]);
  return {
    status,
    favorites,
    setFavorites,
    loading,
    error,
    limit,
    refresh,
    run: update,
    stepVolume: batch.press,
  };
}
