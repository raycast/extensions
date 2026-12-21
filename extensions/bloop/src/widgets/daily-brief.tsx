import { Action, ActionPanel, Icon } from "@raycast/api";
import { useCachedPromise, withCache } from "@raycast/utils";
import * as bloop from "../lib/bloop";
import { fromOpenBloop, launch, openBloopAction, problemState, Widget } from "../lib/widget";

// Short enough for the widget's one bold line: who the email is from and what it's about.
const question =
  "Of my latest unread emails, not counting newsletters and promotions, which matters most? Answer in at most 4 short words, under 25 characters, saying who it's from and what it's about. No full stop, no sources.";

/** What clicking the brief asks, for the full answer with its sources. */
const fullQuestion = "What are my latest unread emails about, and which of them need a reply?";

/** How long the AI's line is kept: Raycast refreshes the counts far more often than it's worth asking the AI. */
const keepFor = 55 * 60 * 1000;

/**
 * How long the widget waits for the AI: Raycast gives a widget's refresh 30 seconds, and the counts
 * shouldn't be lost to a slow answer. Without one in time, the card shows the counts, and the next
 * refresh asks again.
 */
const aiDeadline = 20_000;

/** "68 unread · 2 waiting · 1 failed": the numbers straight from Bloop, the parts that are zero left out. */
async function counts(): Promise<string> {
  return fromOpenBloop(async () => {
    const [accounts, followUps, outbox] = await Promise.all([
      bloop.listAccounts(),
      bloop.listFollowUps().catch(() => []),
      bloop.listOutbox().catch(() => []),
    ]);
    const unread = accounts.reduce((sum, account) => sum + account.unread_in_inbox, 0);
    const waiting = Array.isArray(followUps) ? followUps.length : 0;
    const failed = outbox.filter((email) => email.state === "failed").length;
    const scheduled = outbox.filter((email) => email.state === "scheduled").length;
    return [
      `${unread} unread`,
      waiting && `${waiting} waiting`,
      failed && `${failed} failed`,
      !failed && scheduled && `${scheduled} scheduled`,
    ]
      .filter(Boolean)
      .join(" · ");
  });
}

/** Bloop's AI's line, from the last hour's if there is one. Kept by its question, so a new question isn't answered with the old one's answer. */
const brief = withCache(
  async (question: string): Promise<string> => {
    const answer = await fromOpenBloop(() => bloop.askAI(question, undefined, aiDeadline));
    // Only the answer: no citation markers or the list of sources Bloop adds under it.
    return answer
      .split("\n\n")[0]
      .replace(/\s?\[\d+\](?:\s?[–-]\s?\[\d+\])?/g, "")
      .replace(/[*_`]/g, "")
      .replace(/\.$/, "")
      .trim();
  },
  { maxAge: keepFor, validate: (text) => text.length > 0 },
);

/** Your mail in one glance: the counts that matter, and the one email Bloop's AI says matters most. */
export default function DailyBrief() {
  const numbers = useCachedPromise(counts, [], { keepPreviousData: true });
  const ai = useCachedPromise(brief, [question], { keepPreviousData: true });
  // A failed refresh says so, rather than leaving the last counts to pass for current.
  const problem = problemState(numbers.error);

  if (problem) {
    return (
      <Widget.Status
        isLoading={numbers.isLoading}
        title={problem.title}
        subtitle={problem.subtitle}
        actions={
          <ActionPanel>
            {openBloopAction}
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={numbers.revalidate} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <Widget.Status
      isLoading={numbers.isLoading || ai.isLoading}
      title={numbers.data ?? "Bloop"}
      // When the AI can't answer, as when it's off in Bloop, the counts still stand on their own.
      subtitle={ai.data || (ai.error ? "Bloop AI didn't answer in time" : "Reading your inbox…")}
      actions={
        <ActionPanel>
          <Action
            title="See What Matters"
            icon={Icon.Stars}
            onAction={() => launch("ask-bloop-ai", undefined, { question: fullQuestion })}
          />
          <Action
            title="Open Inbox"
            icon={Icon.Tray}
            onAction={() => launch("inbox", { account: "", unreadOnly: true })}
          />
          <Action title="Open Follow-Ups" icon={Icon.Clock} onAction={() => launch("follow-ups")} />
          <Action title="Ask Bloop AI" icon={Icon.QuestionMark} onAction={() => launch("ask-bloop-ai")} />
          <Action
            title="Ask Again"
            icon={Icon.ArrowClockwise}
            onAction={() => {
              brief.clearCache();
              numbers.revalidate();
              ai.revalidate();
            }}
          />
        </ActionPanel>
      }
    />
  );
}
