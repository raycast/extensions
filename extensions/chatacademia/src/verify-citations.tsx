import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Form,
  Icon,
  LaunchProps,
  List,
  Toast,
  getSelectedText,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise, withAccessToken } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { PaperActions } from "./components/paper-actions";
import { verifyCitations } from "./lib/api";
import { authorize, oauthClient } from "./lib/auth";
import { ErrorEmptyView, showError } from "./lib/feedback";
import { MAX_TITLES, parseReferences } from "./lib/references";
import type { CitationCheck, CitationStatus } from "./lib/types";
import { launchText } from "./lib/launch";

const STATUS: Record<CitationStatus, { label: string; icon: Icon; color: Color }> = {
  matched: { label: "Found", icon: Icon.CheckCircle, color: Color.Green },
  "possible-match": { label: "Possible match", icon: Icon.QuestionMarkCircle, color: Color.Orange },
  "not-found": { label: "Not found", icon: Icon.XMarkCircle, color: Color.Red },
};

const SOURCE_NAMES: Record<string, string> = {
  crossref: "Crossref",
  openalex: "OpenAlex",
  "semantic-scholar": "Semantic Scholar",
  arxiv: "arXiv",
};

function reportText(checks: CitationCheck[]): string {
  return checks
    .map((check) => {
      const best = check.papers[0];
      const where = check.matchedSource ? ` (${SOURCE_NAMES[check.matchedSource] ?? check.matchedSource})` : "";
      return `${STATUS[check.status].label}${where}: ${check.title}${best?.doi ? ` — https://doi.org/${best.doi}` : best ? ` — ${best.url}` : ""}`;
    })
    .join("\n");
}

// `navigationTitle` only when pushed; as the root view Raycast shows the
// command title.
export function CitationResults(props: { titles: string[]; navigationTitle?: string }) {
  const { data, isLoading, error, revalidate } = usePromise(
    async (titles: string[]) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Checking ${titles.length} reference${titles.length > 1 ? "s" : ""}…`,
      });
      const result = await verifyCitations(titles);
      const found = result.citations.filter((item) => item.status === "matched").length;
      toast.style = Toast.Style.Success;
      toast.title = `${found} of ${result.citations.length} found`;
      toast.message = result.creditsCharged ? `${result.creditsCharged} credits used` : undefined;
      return result;
    },
    [props.titles],
    { onError: (failure) => showError(failure, "Check failed") },
  );
  const checks = data?.citations ?? [];

  return (
    <List isLoading={isLoading} isShowingDetail={checks.length > 0} navigationTitle={props.navigationTitle}>
      {error && !isLoading ? <ErrorEmptyView error={error} onRetry={revalidate} /> : null}
      {checks.map((check, index) => {
        const status = STATUS[check.status];
        const best = check.papers[0];
        const candidates = check.papers
          .slice(0, 3)
          .map(
            (paper) =>
              `- **${paper.title}**${paper.year ? ` (${paper.year})` : ""}${paper.doi ? ` · doi:${paper.doi}` : ""}`,
          )
          .join("\n");
        return (
          <List.Item
            key={`${index}-${check.title}`}
            icon={{ source: status.icon, tintColor: status.color }}
            title={check.title}
            accessories={[{ tag: { value: status.label, color: status.color } }]}
            detail={
              <List.Item.Detail
                markdown={[
                  `## ${status.label}`,
                  `**Reference:** ${check.title}`,
                  check.matchedSource
                    ? `Matched in **${SOURCE_NAMES[check.matchedSource] ?? check.matchedSource}**.`
                    : "",
                  candidates
                    ? `### Candidate records\n\n${candidates}`
                    : "_No matching record in Crossref, OpenAlex, Semantic Scholar or arXiv._",
                  check.status === "not-found"
                    ? "> Not found does not prove the reference is fabricated: books, reports and very new work may be missing from these databases."
                    : "> A match confirms the record exists, not that it supports the claim it is cited for.",
                ]
                  .filter(Boolean)
                  .join("\n\n")}
              />
            }
            actions={
              best ? (
                <PaperActions
                  paper={best}
                  extra={
                    <Action.CopyToClipboard
                      title="Copy Report"
                      content={reportText(checks)}
                      shortcut={Keyboard.Shortcut.Common.CopyName}
                    />
                  }
                />
              ) : (
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Report" content={reportText(checks)} />
                  <Action.OpenInBrowser
                    title="Search Google Scholar"
                    url={`https://scholar.google.com/scholar?q=${encodeURIComponent(check.title)}`}
                  />
                </ActionPanel>
              )
            }
          />
        );
      })}
      {data?.limitations?.length ? (
        <List.Section title="Notes">
          {data.limitations.map((note) => (
            <List.Item key={note} icon={Icon.Info} title={note} detail={<List.Item.Detail markdown={note} />} />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function VerifyCitations(
  props: LaunchProps<{ arguments: Arguments.VerifyCitations; launchContext?: { references?: string } }>,
) {
  const direct = (
    props.arguments.reference ||
    props.launchContext?.references ||
    launchText(props.fallbackText, "Verify Citations") ||
    ""
  ).trim();
  const { push } = useNavigation();
  const [references, setReferences] = useState("");
  const referencesEdited = useRef(false);
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (direct) return;
    (async () => {
      const selected = await getSelectedText().catch(() => "");
      if (selected.trim() && !referencesEdited.current) {
        setReferences((current) => current || selected.trim());
      }
    })();
  }, []);

  const directTitles = useMemo(() => parseReferences(direct).slice(0, MAX_TITLES), [direct]);
  if (direct) return <CitationResults titles={directTitles} />;

  const titles = parseReferences(references);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Verify Citations"
            icon={Icon.CheckCircle}
            onSubmit={() => {
              if (titles.length === 0) return setError("Paste at least one reference");
              push(<CitationResults titles={titles.slice(0, MAX_TITLES)} navigationTitle="Citation Check" />);
            }}
          />
          <Action
            title="Paste from Clipboard"
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={async () => {
              referencesEdited.current = true;
              setReferences((await Clipboard.readText())?.trim() ?? "");
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Check that references exist in Crossref, OpenAlex, Semantic Scholar and arXiv. Paste up to 5 references, one per line; any common citation style works." />
      <Form.TextArea
        id="references"
        title="References"
        placeholder={
          "Vaswani, A., et al. (2017). Attention is all you need. NeurIPS.\nDoe J. A made-up study of everything. J Imaginary Res. 2021;3:1-9."
        }
        value={references}
        error={error}
        onChange={(value) => {
          referencesEdited.current = true;
          setReferences(value);
          setError(undefined);
        }}
      />
      {titles.length > 0 ? (
        <Form.Description
          title="Titles to Check"
          text={titles
            .slice(0, MAX_TITLES)
            .map((title, index) => `${index + 1}. ${title}`)
            .join("\n")
            .concat(titles.length > MAX_TITLES ? `\n(only the first ${MAX_TITLES} are checked)` : "")}
        />
      ) : null}
    </Form>
  );
}

export default withAccessToken({ authorize, client: oauthClient })(VerifyCitations);
