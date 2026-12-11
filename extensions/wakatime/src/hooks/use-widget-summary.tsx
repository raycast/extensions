import { Action, ActionPanel, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import type { InsightContext } from "../coding-insights";
import { getSummary } from "../utils/api";
import { openInsights } from "../utils/open-insights";
import { service, session } from "../utils/oauth";

export function useWidgetSummary(context: InsightContext, refreshMinutes: number) {
  const { data, isLoading, error, revalidate } = usePromise(
    (range: InsightContext["range"]) => getSummary(range),
    [context.range],
    { onError: () => undefined },
  );

  // Raycast runs the manifest interval while hidden. Keep a visible card up to date too.
  useEffect(() => {
    const timer = setInterval(revalidate, refreshMinutes * 60_000);
    return () => clearInterval(timer);
  }, [revalidate, refreshMinutes]);

  const summary = data?.result;
  const recovery = data && !data.ok ? data.recovery : undefined;
  const failed =
    error || (data && (!Array.isArray(summary?.data) || !Number.isFinite(summary?.cumulative_total?.seconds)));
  const signIn = async () => {
    // authorize() otherwise reuses an expired access token that has no refresh token.
    const stored = await service.client.getTokens();
    if (stored?.isExpired() && !stored.refreshToken) await session.invalidate(stored.accessToken);
    await service.authorize();
    await revalidate();
  };

  const refresh = <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />;
  const preferences = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
  );
  const actions = (
    <ActionPanel>
      {recovery === "sign-in" && <Action title="Connect Account" icon={Icon.Person} onAction={signIn} />}
      {recovery === "preferences" && preferences}
      {failed && refresh}
      <Action title="Open Coding Insights" icon={Icon.BarChart} onAction={() => openInsights(context)} />
      {!failed && refresh}
      {recovery !== "preferences" && preferences}
    </ActionPanel>
  );

  let emptyState = <Widget.EmptyState title="No activity" subtitle={context.range} />;
  if (recovery === "sign-in") {
    emptyState = <Widget.EmptyState title="Signed out" subtitle="Sign in to WakaTime" />;
  } else if (recovery === "preferences") {
    emptyState = <Widget.EmptyState title="Check credentials" subtitle="Open extension preferences" />;
  } else if (failed) {
    emptyState = <Widget.EmptyState title="Couldn’t load activity" subtitle="Select to retry" />;
  }

  return { summary: failed ? undefined : summary, isLoading, actions, emptyState };
}
