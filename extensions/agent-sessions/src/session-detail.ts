import { trimPreview } from "./previews.ts";
import type { Session } from "./status";

// Only render links we construct. Agent Markdown can contain remote images or app URLs.
function plain(value: string) {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[\\`*_{}[\]<>#|~]/g, "\\$&")
    .replace(/\n/g, "  \n");
}

export function pullRequests(item: Session) {
  const source = [
    item.latestResponse,
    item.summary,
    ...(item.links ?? []),
  ].join("\n");
  const urls =
    source.match(
      /https:\/\/(?:github\.com\/[\w.-]+\/[\w.-]+\/pull|gitlab\.com\/(?:[\w.-]+\/){2,}-\/merge_requests)\/\d+\b/g,
    ) ?? [];
  return [...new Set(urls)].map((url) => ({
    url,
    label: url
      .replace(/^https:\/\/[^/]+\//, "")
      .replace(/\/(?:pull|-\/merge_requests)\//, " #"),
  }));
}

export function sessionDetail(
  item: Session,
  source: string,
  status: string,
  age: string,
) {
  const sections = [
    `## ${plain(trimPreview(item.title.replace(/\s+/g, " "), 120))}`,
    `${plain(source)} · ${status} · ${age}`,
  ];
  if (item.status === "attention") {
    const heading = {
      approval: "Approval needed",
      question: "Question for you",
      review: "Review needed",
    }[item.attentionKind ?? "review"];
    const count =
      (item.pendingCount ?? 0) > 1 ? ` · ${item.pendingCount} pending` : "";
    sections.push(
      `### ${heading}${count}\n\n${plain(item.attentionDetail || item.reason)}`,
    );
  } else if (item.status === "error" || item.status === "unknown") {
    sections.push(plain(item.reason));
  }
  if (item.workers?.length) {
    const rows = item.workers.map((worker) => {
      const state =
        worker.status === "attention"
          ? "Needs you"
          : worker.status === "error"
            ? "Error"
            : "Working";
      const detail = worker.attentionDetail || worker.summary;
      return `- **${state}** · ${plain(worker.title)}${detail ? " — " + plain(detail) : ""}`;
    });
    sections.push("### Workers\n\n" + rows.join("\n"));
  }
  const response = item.latestResponse || item.summary;
  if (response) sections.push("### Latest response\n\n" + plain(response));
  else if (
    !["attention", "error", "unknown"].includes(item.status) &&
    !item.workers?.length
  )
    sections.push(plain(item.reason));
  const links = pullRequests(item);
  if (links.length)
    sections.push(
      "### Pull requests\n\n" +
        links.map(({ label, url }) => `- [${label}](${url})`).join("\n"),
    );
  if (item.changedFiles?.length) {
    const paths = item.changedFiles.map((path) =>
      item.cwd && path.startsWith(item.cwd + "/")
        ? path.slice(item.cwd.length + 1)
        : path,
    );
    sections.push(
      "### File edits\n\n" + paths.map((path) => "- " + plain(path)).join("\n"),
    );
  }
  if (item.cwd) sections.push("---\n\n" + plain(item.cwd));
  return sections.join("\n\n");
}
