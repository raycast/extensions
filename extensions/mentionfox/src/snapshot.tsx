import { Action, ActionPanel, Detail, Form, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Snapshot, callTool } from "./lib";

const KINDS = [
  ["company", "Company"],
  ["founder", "Founder"],
  ["investor", "Investor"],
  ["executive", "Executive"],
  ["vc_firm", "Venture firm"],
  ["publication", "Publication"],
  ["physician", "Physician"],
];

function Result(props: { subject: string; kind: string; company: string }) {
  const { subject, kind, company } = props;
  const { data, isLoading, error } = usePromise(
    (s: string, k: string, c: string) =>
      callTool<Snapshot>("get_snapshot", { subject: s, subject_type: k, ...(c ? { company: c } : {}) }),
    [subject, kind, company],
  );

  const markdown = error
    ? `# Could not get the brief\n\n${error.message}`
    : isLoading
      ? "Writing the brief…"
      : data?.still_writing
        ? `# Still being written\n\nThe brief on **${subject}** is taking longer than this connection waits. It is already charged, so open this command again in a minute and you are handed it for nothing.`
        : data?.report
          ? data.report
          : `# Nothing to show\n\n${data?.note ?? data?.error ?? "There was too little on the record about this subject, or no such subject. Nothing is charged in that case."}`;

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        data?.report ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Subject" text={subject} />
            <Detail.Metadata.Label title="Already bought" text={data.already_bought ? "Yes, this was free" : "No"} />
            {data.made_at ? <Detail.Metadata.Label title="Written" text={data.made_at} /> : null}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {data?.public_url && <Action.OpenInBrowser title="Open Shareable Page" url={data.public_url} />}
          {data?.report && <Action.CopyToClipboard title="Copy Brief" content={data.report} />}
          <Action.OpenInBrowser title="See Plans and Credits" url="https://mentionfox.com/pricing?ref=raycast" />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Get Snapshot"
            onSubmit={(v: { subject: string; kind: string; company: string }) =>
              push(<Result subject={v.subject.trim()} kind={v.kind} company={(v.company ?? "").trim()} />)
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="subject" title="Who or What" placeholder="A person's name or a firm" />
      <Form.Dropdown id="kind" title="Kind" defaultValue="company">
        {KINDS.map(([value, title]) => (
          <Form.Dropdown.Item key={value} value={value} title={title} />
        ))}
      </Form.Dropdown>
      <Form.TextField id="company" title="Employer or Domain" placeholder="Optional, when the name is common" />
      <Form.Description text="A brief is charged in MentionFox credits; asking again for the same subject is free. See plans and credits at mentionfox.com/pricing. Do not use it for credit, employment or housing decisions." />
    </Form>
  );
}
