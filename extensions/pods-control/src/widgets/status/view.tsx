import { useState } from "react";
import { isCliInstalled } from "../../cli/discovery";
import { mapConfirmedStateToCard } from "./card";
import { MemoizedPodsStatusCard } from "./card-view";
import { useConfirmedStateStore } from "./use-confirmed-state-store";
import { useStatusRefreshRequest } from "./use-status-refresh-request";

export default function PodsStatusWidget() {
  const store = useConfirmedStateStore();
  const isRefreshPodsStatusTurnedOff = useStatusRefreshRequest();
  const [isCliInstalledOnFirstRender] = useState(isCliInstalled);
  const card = mapConfirmedStateToCard({
    store,
    isRefreshPodsStatusTurnedOff,
    isCliInstalled: isCliInstalledOnFirstRender,
    nowEpochMilliseconds: Date.now(),
  });
  return <MemoizedPodsStatusCard card={card} />;
}
