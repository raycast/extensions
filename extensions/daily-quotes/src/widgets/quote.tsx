import { Action, ActionPanel, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useEffect, useState } from "react";
import { copyText, currentQuote, localDay, type Quote } from "../quotes";
import { readQuote } from "../storage";

export default function DailyQuoteWidget() {
  const [quote, setQuote] = useState<Quote>();

  useEffect(() => {
    void readQuote().then(setQuote, () => setQuote(currentQuote(localDay())));
  }, []);

  return (
    <Widget.Status
      isLoading={quote === undefined}
      title={quote ? `“${quote.text}”` : "Daily Quote"}
      subtitle={quote && `— ${quote.author}`}
      actions={
        <ActionPanel>
          <Action
            title="Show Daily Quote"
            onAction={() => launchCommand({ name: "today-quote", type: LaunchType.UserInitiated })}
          />
          {quote && <Action.CopyToClipboard title="Copy Quote" content={copyText(quote)} />}
        </ActionPanel>
      }
    />
  );
}
