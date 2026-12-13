import { useState } from "react";
import { isCliInstalled } from "../../cli/discovery";
import { mapConfirmedStateToCard } from "./card";
import { MemoizedPodsStatusCard } from "./card-view";
import { useConfirmedStateStore } from "./use-confirmed-state-store";
import { useStatusRefreshRequest } from "./use-status-refresh-request";

export default function PodsStatusWidget() {
  const { store, rereadStore } = useConfirmedStateStore();
  // The folder watch can report a write after the request settles.
  const statusRefreshRequestState = useStatusRefreshRequest(rereadStore);
  const [isCliInstalledOnFirstRender] = useState(isCliInstalled);
  const card = mapConfirmedStateToCard({
    store,
    isStatusRefreshRequestPending: statusRefreshRequestState === "pending",
    isRefreshPodsStatusTurnedOff: statusRefreshRequestState === "refresh-pods-status-turned-off",
    isCliInstalled: isCliInstalledOnFirstRender,
    nowEpochMilliseconds: Date.now(),
  });
  return <MemoizedPodsStatusCard card={card} />;
}
