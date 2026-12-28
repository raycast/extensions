import { environment, launchCommand, LaunchType } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Alarm } from "../core/types";
import {
  reconcileAndCheckDue,
  triggerDueAlarms,
  type ShowHUD,
} from "../backend/ring";
import { preferences, report } from "./preferences";

export function useAlarms(showHud?: ShowHUD) {
  const [rows, setRows] = useState<Alarm[]>([]);
  const [error, setError] = useState<Error>();
  const [isLoading, setLoading] = useState(true);
  const active = useRef(false);
  const lastWake = useRef(0);
  const refresh = useCallback(() => {
    function fail(reason: unknown) {
      const failure = reason instanceof Error ? reason : Error(String(reason));
      setError((previous) =>
        previous?.message === failure.message ? previous : failure,
      );
    }
    try {
      const settings = preferences();
      const current = reconcileAndCheckDue(settings);
      setRows(current.rows);
      setError(undefined);
      if (showHud && current.due.length && !active.current) {
        active.current = true;
        setLoading(true);
        void triggerDueAlarms(settings, showHud, {
          assetsPath: environment.assetsPath,
          onClaim: setRows,
        })
          .finally(() => {
            active.current = false;
            setLoading(false);
            setRows(reconcileAndCheckDue(settings).rows);
          })
          .catch(fail);
      } else if (
        !showHud &&
        process.platform === "win32" &&
        current.due.length > 0 &&
        Date.now() - lastWake.current > 3000
      ) {
        lastWake.current = Date.now();
        void launchCommand({
          name: "check-alarms",
          type: LaunchType.Background,
        }).catch(() => undefined);
      }
    } catch (reason) {
      fail(reason);
    } finally {
      if (!active.current) setLoading(false);
    }
  }, [showHud]);
  useEffect(refresh, [refresh]);
  useEffect(() => {
    if (error && environment.entryPointName !== "menu-bar-alarms")
      void report(error, "Could Not Load Alarms");
  }, [error]);
  return { rows, error, isLoading, refresh };
}
