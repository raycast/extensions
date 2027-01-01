import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { agentStats, isOldRead, isStaleOffer, widgetEmpty } from "../agents-model";
import { agentsStamp, isFresh, keptAgents, readAgents } from "../agents-read";
import type { AgentsRead } from "../agents-read";
import { windowWords } from "../growth-parts";
import { formatCompact, formatSignedCompact } from "../mint-cli";
import { scannedAgo } from "../recent-answer";
import { WATCH_MS } from "../use-mint-changes";

async function openCommand(name: string, title: string, context?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    // Raycast refuses when that command is turned off in its settings.
    await showFailureToast(error, { title: `${title} did not open` });
  }
}

/** A look that found nothing new is not repeated sooner, unless Mint wrote something. */
const RETRY_MS = 30_000;

const openAgents = (tool?: string) => openCommand("mint-agents", "AI Agents", tool ? { tool } : undefined);

/**
 * AI on This Mac (2026-12-23), on Raycast's home screen: the figures of the AI Agents page. The last answer is drawn at
 * once; sizes ten minutes old or older are measured again, and while the card is on screen it follows what Mint writes.
 * It only reads: every run starts from the page.
 */
export default function AgentsWidget() {
  const [read, setRead] = useState<AgentsRead | undefined>(() => keptAgents());
  const [loading, setLoading] = useState(() => !isFresh(read));
  // The last try ended without an answer: the figures shown are the ones before it (Raycast's review of #36375).
  const [failed, setFailed] = useState(false);
  const latest = useRef(read);
  const again = useRef<() => void>(() => undefined);

  useEffect(() => {
    const ended = new AbortController();
    let reading = false;
    // What Mint had written, and when, at the last try: a disk that did not answer is not asked again every look.
    let tried = { stamp: "", at: 0 };
    const look = async (asked = false) => {
      const stamp = agentsStamp();
      if (reading || (!asked && isFresh(latest.current, Date.now(), stamp))) return;
      if (!asked && tried.stamp === stamp && Date.now() - tried.at < RETRY_MS) return;
      reading = true;
      if (asked) setLoading(true);
      tried = { stamp, at: Date.now() };
      try {
        const next = await readAgents({ signal: ended.signal });
        if (ended.signal.aborted) return;
        setFailed(!next);
        if (!next) return;
        latest.current = next;
        setRead(next);
      } catch {
        // The figures shown stay, marked as the last ones; a later look tries again.
        if (!ended.signal.aborted) setFailed(true);
      } finally {
        reading = false;
        if (!ended.signal.aborted) setLoading(false);
      }
    };
    again.current = () => void look(true);
    void look();
    const timer = setInterval(() => void look(), WATCH_MS);
    return () => {
      clearInterval(timer);
      ended.abort();
    };
  }, []);

  const stats = read ? agentStats(read.answer, windowWords) : [];
  const offerAt = read?.answer.offerAt;
  const stale = isStaleOffer(offerAt, Date.now());
  const old = isOldRead(read?.answer.at, { failed, loading });
  const tryAgain = old ? (
    <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => again.current()} />
  ) : null;
  const empty = widgetEmpty(Boolean(read), old);
  return (
    <Widget.Stats
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action title="Open AI Agents" icon={Icon.Stars} onAction={() => openAgents()} />
          {tryAgain}
          <Action title="Open Free Disk" icon={Icon.HardDrive} onAction={() => openCommand("mint-scan", "Free Disk")} />
        </ActionPanel>
      }
    >
      {stats.map((stat) => (
        <Widget.Stats.Item
          key={stat.id}
          id={stat.id}
          value={stat.signed ? formatSignedCompact(stat.bytes) : formatCompact(stat.bytes)}
          title={stat.title}
          isStale={old || (stat.id === "back" && stale)}
          tooltip={
            stat.id === "back" && stale
              ? `Last Scan ${scannedAgo(offerAt!)}`
              : old
                ? `Measured ${scannedAgo(read!.answer.at)}`
                : stat.tooltip
          }
          actions={
            <ActionPanel>
              <Action title="Open AI Agents" icon={Icon.Stars} onAction={() => openAgents(stat.tool)} />
              {tryAgain}
              <Action
                title="Open Free Disk"
                icon={Icon.HardDrive}
                onAction={() => openCommand("mint-scan", "Free Disk")}
              />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
    </Widget.Stats>
  );
}
