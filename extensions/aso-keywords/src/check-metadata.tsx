import { useState } from "react";
import { Action, ActionPanel, Detail, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { checkMetadata, type MetadataReport } from "./api";

type Values = { title: string; subtitle: string; keywords: string };

const LIMITS: Values = { title: "30", subtitle: "30", keywords: "100" };
const escape = (text: string) => text.replace(/[\\`*_{}[\]<>#|]/g, "\\$&");

function markdown(r: MetadataReport): string {
  const lines = ["# App Store Metadata", ""];
  if (!r.issues.length && !r.appReviewRisks.length) lines.push("No problems found.", "");
  if (r.issues.length)
    lines.push("## Wasted Characters and Limits", "", ...r.issues.map((i) => `- ${escape(i.detail)}`), "");
  if (r.appReviewRisks.length)
    lines.push(
      "## App Review Risks",
      "",
      ...r.appReviewRisks.map(
        (x) => `- **${escape(x.field)}: “${escape(x.found)}”** — ${escape(x.why)} (${x.guideline})`,
      ),
      "",
    );
  if (r.charactersFreed > 0)
    lines.push(
      `## Cleaned Keyword Field (${r.charactersFreed} Characters Freed)`,
      "",
      "```",
      r.cleanedKeywords,
      "```",
      "",
    );
  if (r.notes.length) lines.push("## Good to Know", "", ...r.notes.map((n) => `- ${escape(n)}`));
  return lines.join("\n");
}

function Report({ report }: { report: MetadataReport }) {
  return (
    <Detail
      navigationTitle="Metadata Check"
      markdown={markdown(report)}
      metadata={
        <Detail.Metadata>
          {(["title", "subtitle", "keywords"] as const).map((f) => (
            <Detail.Metadata.Label
              key={f}
              title={f[0].toUpperCase() + f.slice(1)}
              text={`${report.lengths[f]} of ${report.limits[f]}`}
              icon={report.lengths[f] > report.limits[f] ? Icon.XMarkCircle : Icon.CheckCircle}
            />
          ))}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {report.cleanedKeywords && (
            <Action.CopyToClipboard title="Copy Cleaned Keyword Field" content={report.cleanedKeywords} />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();
  const [isLoading, setLoading] = useState(false);
  const [values, setValues] = useState<Values>({ title: "", subtitle: "", keywords: "" });
  const field = (id: keyof Values) => ({
    id,
    value: values[id],
    onChange: (text: string) => setValues((v) => ({ ...v, [id]: text })),
    info: `${[...values[id]].length} of ${LIMITS[id]} characters`,
  });

  async function submit() {
    if (!values.title.trim() && !values.subtitle.trim() && !values.keywords.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "Fill in at least one field" });
      return;
    }
    setLoading(true);
    try {
      push(<Report report={await checkMetadata(values, "us")} />);
    } catch (error) {
      await showFailureToast(error, { title: "Metadata was not checked" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Check Metadata" icon={Icon.CheckCircle} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="Habit Tracker: Daily Goals" {...field("title")} />
      <Form.TextField title="Subtitle" placeholder="Build routines that stick" {...field("subtitle")} />
      <Form.TextArea title="Keywords" placeholder="routine,planner,streak" {...field("keywords")} />
    </Form>
  );
}
