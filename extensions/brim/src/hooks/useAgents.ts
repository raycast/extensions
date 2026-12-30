import { showToast } from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect } from "react";
import { applyAgentOrder, fetchBrimAgents } from "../utils/brim-agents";
import { FeedSetupNeeded, installFeed } from "../utils/claude-feed";
import { getReportRefreshInterval } from "../utils/usage-report";

/** Every agent in the user's order, refreshed while on screen. */
export function useAgents() {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchBrimAgents);
  useEffect(() => {
    const id = setInterval(revalidate, getReportRefreshInterval());
    return () => clearInterval(id);
  }, [revalidate]);
  const [order, setOrder] = useCachedState<string[]>("agent-order", []);
  const agents = applyAgentOrder(data ?? [], order);
  const needsSetup = error instanceof FeedSetupNeeded;

  const setUpFeed = async () => {
    try {
      await installFeed();
      await showToast({ title: "Feed Set Up", message: "Limits appear after Claude Code's next reply." });
      revalidate();
    } catch (setupError) {
      await showFailureToast(setupError, { title: "Couldn't Set Up the Feed" });
    }
  };

  return {
    agents,
    setOrder,
    isLoading,
    error,
    revalidate,
    needsSetup,
    setUpFeed,
    /** Without Brim, the feed's Claude Code reading is the only agent. */
    withoutBrim: needsSetup || (agents.length === 1 && agents[0].id === "claude-code"),
  };
}
