import { useEffect, useState } from "react";
import { readConfirmedStateStore } from "../../confirmed-state/read";
import { requestStatusRefreshForWidgetRefresh } from "./status-refresh-request";

export function useStatusRefreshRequest(): boolean {
  const [isRefreshPodsStatusTurnedOff, setIsRefreshPodsStatusTurnedOff] = useState(false);
  useEffect(() => {
    // The card can show the last confirmed state without waiting for a status refresh.
    void requestStatusRefreshForWidgetRefresh(readConfirmedStateStore(), Date.now()).then((requestOutcome) => {
      if (requestOutcome === "refresh-pods-status-turned-off") setIsRefreshPodsStatusTurnedOff(true);
    });
  }, []);
  return isRefreshPodsStatusTurnedOff;
}
