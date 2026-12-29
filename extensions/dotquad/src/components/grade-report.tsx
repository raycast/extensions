import { Action, ActionPanel, Color, Icon, List, type Image } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { api } from "../lib/api";
import { links } from "../lib/links";
import {
  fixFirst,
  plain,
  problemCount,
  reportText,
  sectionGrade,
  sortFindings,
} from "../lib/report";
import type { Finding, Report } from "../lib/types";
import { COPY_ALL, COPY_JSON, Failure, FLAG, gradeColor, OPEN, RELOAD, SIGNAL } from "../lib/ui";

const LEVELS: Record<Finding["level"], Image.ImageLike> = {
  fail: { source: Icon.XMarkCircle, tintColor: FLAG },
  warn: { source: Icon.ExclamationMark, tintColor: FLAG },
  info: { source: Icon.Info, tintColor: Color.SecondaryText },
  pass: { source: Icon.CheckCircle, tintColor: SIGNAL },
};

/** The domain report card: each part's grade, and how to fix each problem. */
export function GradeReport({ domain }: { domain: string }) {
  const { data, error, isLoading, revalidate } = usePromise(api.check, [domain], {
    onError: () => {},
  });
  const failed = error && !isLoading;
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data) && !failed}
      navigationTitle={domain}
      searchBarPlaceholder="Filter problems"
    >
      {failed ? (
        <Failure error={error} retry={revalidate} />
      ) : (
        data && <ReportItems report={data} reload={revalidate} />
      )}
    </List>
  );
}

function ReportItems({ report, reload }: { report: Report; reload: () => void }) {
  const actions = (finding?: Finding) => (
    <ActionPanel>
      <Action.OpenInBrowser
        title="Open Full Report"
        url={links.report(report.domain)}
        shortcut={OPEN}
      />
      {finding && (
        <Action.CopyToClipboard
          title="Copy Finding"
          content={`${finding.title}. ${finding.detail}`}
        />
      )}
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Report as Text"
          content={reportText(report)}
          shortcut={COPY_ALL}
        />
        <Action.CopyToClipboard
          title="Copy as JSON"
          content={JSON.stringify(report, null, 2)}
          shortcut={COPY_JSON}
        />
      </ActionPanel.Section>
      <Action title="Grade Again" icon={Icon.ArrowClockwise} shortcut={RELOAD} onAction={reload} />
    </ActionPanel>
  );

  const first = fixFirst(report);
  const overview = [
    `# ${plain(report.domain)}: ${report.grade ?? "not graded"}`,
    report.grade
      ? `${problemCount(report.problems)}.${first.length > 1 ? " Fix these first:" : ""}`
      : "Dotquad couldn't grade this domain. That isn't a warning on its own.",
    first.map((f, i) => `${i + 1}. ${plain(f.title)}`).join("\n"),
  ].join("\n\n");

  return (
    <>
      <List.Item
        icon={{ source: Icon.Globe, tintColor: Color.SecondaryText }}
        title="Overall"
        accessories={[
          { tag: { value: report.grade ?? "Not graded", color: gradeColor(report.grade) } },
        ]}
        detail={
          <List.Item.Detail
            markdown={overview}
            metadata={
              <List.Item.Detail.Metadata>
                {report.sections.map((s) => (
                  <List.Item.Detail.Metadata.TagList key={s.id} title={s.title}>
                    <List.Item.Detail.Metadata.TagList.Item
                      text={sectionGrade(s)}
                      color={gradeColor(s.grade)}
                    />
                  </List.Item.Detail.Metadata.TagList>
                ))}
              </List.Item.Detail.Metadata>
            }
          />
        }
        actions={actions()}
      />
      {report.sections.map((s) => (
        <List.Section key={s.id} title={s.title} subtitle={sectionGrade(s)}>
          {s.findings.length ? (
            sortFindings(s.findings).map((f) => (
              <List.Item
                key={f.id}
                icon={LEVELS[f.level]}
                title={f.title}
                keywords={[s.title]}
                detail={
                  <List.Item.Detail markdown={`## ${plain(f.title)}\n\n${plain(f.detail)}`} />
                }
                actions={actions(f)}
              />
            ))
          ) : (
            <List.Item
              icon={s.status === "ok" ? LEVELS.pass : LEVELS.info}
              title={s.status === "ok" ? "No problems found" : sectionGrade(s)}
              keywords={[s.title]}
              detail={<List.Item.Detail markdown={plain(s.summary)} />}
              actions={actions()}
            />
          )}
        </List.Section>
      ))}
    </>
  );
}
