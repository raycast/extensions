import { Action, ActionPanel, Detail, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { callMemberTool, type Json } from "./api";
import { ErrorDetail } from "./errors";
import { arr, gbp, NOT_ADVICE, obj, plain, scoreText, str, table, verdictColor } from "./format";

/** A check's headline as get_check and run_check give it (CHECK_HEADLINE on the server). */
export function checkMarkdown(check: Json): string {
  const headline = obj(check.headline);
  const place = [str(check.address), str(check.postcode)].filter(Boolean).join(", ") || "Checked property";
  const lead = str(headline.strategy);
  const verdictLine = [
    lead,
    typeof headline.score === "number" ? `${scoreText(headline.score)}/100` : "",
    str(headline.verdict),
  ]
    .filter(Boolean)
    .join(" · ");

  const strategies = arr(check.strategies).map((s) => {
    const row = obj(s);
    const name = `${str(row.strategy)}${row.best === true ? " (best)" : ""}`;
    const score = typeof row.score === "number" ? `${scoreText(row.score)} · ${str(row.verdict)}` : str(row.verdict);
    return [name, score] as [string, string];
  });
  const facts = arr(check.keyFacts).map((f) => {
    const row = obj(f);
    return [str(row.label), str(row.value)] as [string, string];
  });

  const toConfirm = arr(headline.toConfirm).map((c) => {
    const row = obj(c);
    return `- **${str(row.what)}** ${str(row.todo)}`.trim();
  });

  return [
    `# ${place}`,
    verdictLine ? `**${verdictLine}**` : "",
    str(headline.title) ? `### ${str(headline.title)}` : "",
    str(headline.summary),
    str(headline.borderlineBecause) ? `_Borderline because: ${str(headline.borderlineBecause)}_` : "",
    facts.length ? `## Key figures\n\n${table(["Figure", lead || "Value"], facts)}` : "",
    toConfirm.length ? `## To confirm before an offer\n\n${toConfirm.join("\n")}` : "",
    strategies.length ? `## Every strategy\n\n${table(["Strategy", "Score"], strategies)}` : "",
    str(check.note) ? `_${str(check.note)}_` : NOT_ADVICE,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function CheckMetadata({ check }: { check: Json }) {
  const headline = obj(check.headline);
  const checkedAt = str(check.checkedAt);
  return (
    <Detail.Metadata>
      {str(headline.verdict) ? (
        <Detail.Metadata.TagList title="Verdict">
          <Detail.Metadata.TagList.Item text={str(headline.verdict)} color={verdictColor(headline.verdict)} />
        </Detail.Metadata.TagList>
      ) : null}
      {typeof headline.score === "number" ? (
        <Detail.Metadata.Label title="Score" text={`${scoreText(headline.score)} / 100`} />
      ) : null}
      {str(headline.strategy) ? <Detail.Metadata.Label title="Strategy" text={str(headline.strategy)} /> : null}
      {typeof check.askingPrice === "number" ? (
        <Detail.Metadata.Label title="Checked at" text={gbp(check.askingPrice)} />
      ) : null}
      {plain(headline.confidence) ? (
        <Detail.Metadata.Label title="Confidence" text={plain(headline.confidence)} />
      ) : null}
      {checkedAt ? (
        <Detail.Metadata.Label title="Checked" text={new Date(checkedAt).toLocaleDateString("en-GB")} />
      ) : null}
      {str(check.url) ? (
        <Detail.Metadata.Link title="Full check" target={str(check.url)} text="Open on What Property" />
      ) : null}
    </Detail.Metadata>
  );
}

export function CheckActions({ check, onReload }: { check: Json; onReload?: () => void }) {
  return (
    <ActionPanel>
      {str(check.url) ? <Action.OpenInBrowser title="Open Full Check" url={str(check.url)} /> : null}
      {str(check.address) ? (
        <Action.CopyToClipboard
          title="Copy Address"
          content={[str(check.address), str(check.postcode)].filter(Boolean).join(", ")}
        />
      ) : null}
      {onReload ? (
        <Action
          title="Reload"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onReload}
        />
      ) : null}
    </ActionPanel>
  );
}

/** A saved check, read afresh: free. */
export function CheckDetail({ id }: { id: string }) {
  const { data, isLoading, error, revalidate } = usePromise(
    (checkId: string) => callMemberTool("get_check", { checkId }),
    [id],
  );
  if (error) return <ErrorDetail error={error} onRetry={revalidate} />;
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={str(data?.address) || "Check"}
      markdown={data ? checkMarkdown(data) : ""}
      metadata={data ? <CheckMetadata check={data} /> : undefined}
      actions={data ? <CheckActions check={data} onReload={revalidate} /> : undefined}
    />
  );
}
