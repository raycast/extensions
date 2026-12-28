import { Action, ActionPanel, Detail, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import { ApiError, EInvoiceIssue, EInvoiceReport, validateEInvoice } from "./api";

const MAX_BYTES = 10 * 1024 * 1024;

function escapeCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

function issueRows(title: string, issues: EInvoiceIssue[]): string[] {
  if (issues.length === 0) return [];
  const rows = [`## ${title} (${issues.length})`, "", "| Rule | Message |", "| --- | --- |"];
  for (const issue of issues.slice(0, 50)) {
    rows.push(`| ${escapeCell(issue.rule || "")} | ${escapeCell(issue.message || "")} |`);
  }
  if (issues.length > 50) rows.push("", `${issues.length - 50} more not shown.`);
  rows.push("");
  return rows;
}

export function reportMarkdown(fileName: string, report: EInvoiceReport): string {
  const errors = report.errors || [];
  const warnings = report.warnings || [];
  const lines = [
    report.valid ? `# ✅ ${fileName} is valid` : `# ❌ ${fileName} is not valid`,
    "",
    `**Format:** ${report.format || "Unknown"}${report.from_pdf ? " (XML read from the PDF)" : ""}`,
    "",
  ];
  if (report.checks && report.checks.length > 0) {
    lines.push("| Check | Result | Errors | Warnings |", "| --- | --- | --- | --- |");
    for (const check of report.checks) {
      lines.push(
        `| ${escapeCell(check.check)} | ${check.passed ? "Passed" : "Failed"} | ${check.errors} | ${check.warnings} |`,
      );
    }
    lines.push("");
  }
  lines.push(...issueRows("Errors", errors), ...issueRows("Warnings", warnings));
  if (report.rules) lines.push(`Rules: ${report.rules}. The file is not stored.`);
  return lines.join("\n");
}

function ReportView({ fileName, report }: { fileName: string; report: EInvoiceReport }) {
  const markdown = reportMarkdown(fileName, report);
  return (
    <Detail
      navigationTitle={fileName}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Report" content={markdown} />
          <Action.OpenInBrowser title="Open E-Invoice Validator" url="https://receiptedit.com/e-invoice-validator" />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();

  async function handleSubmit(values: { files: string[] }) {
    const path = values.files?.[0];
    if (!path) {
      await showToast({ style: Toast.Style.Failure, title: "Choose an XML or PDF file" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Checking the e-invoice" });
    try {
      const info = await stat(path);
      if (info.size > MAX_BYTES) throw new Error("The file is larger than 10 MB.");
      const data = await readFile(path);
      const isPdf = data.subarray(0, 4).toString("latin1") === "%PDF";
      const report = await validateEInvoice(data, isPdf);
      toast.style = report.valid ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = report.valid ? "Valid e-invoice" : `${(report.errors || []).length} errors found`;
      push(<ReportView fileName={basename(path)} report={report} />);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not check the file";
      toast.message = error instanceof ApiError || error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Validate" icon={Icon.CheckCircle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Checks XRechnung, Peppol BIS Billing 3.0, EN 16931 UBL or CII XML, and Factur-X or ZUGFeRD PDFs against the official rules. Free, no key needed. The file is not stored." />
      <Form.FilePicker id="files" title="E-Invoice File" allowMultipleSelection={false} />
    </Form>
  );
}
