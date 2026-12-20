import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  Toast,
  getPreferenceValues,
  open,
  showHUD,
  showToast,
} from "@raycast/api";
import type { ReactNode } from "react";
import { APP_ORIGIN } from "../lib/config";
import { confirmDelete } from "../lib/confirm";
import {
  CITATION_STYLES,
  CITATION_STYLE_NAMES,
  doiUrl,
  formatCitation,
  formatInTextCitation,
  type CitationStyle,
} from "../lib/citation";
import { removeSavedPaper, savePaper } from "../lib/storage";
import type { Paper } from "../lib/types";

export function preferredStyle(): CitationStyle {
  const { citationStyle } = getPreferenceValues<Preferences>();
  return (CITATION_STYLES as readonly string[]).includes(citationStyle) ? (citationStyle as CitationStyle) : "apa";
}

export function CitationActions(props: { paper: Paper }) {
  const style = preferredStyle();
  return (
    <>
      <Action.CopyToClipboard
        title={`Copy ${CITATION_STYLE_NAMES[style]} Citation`}
        content={formatCitation(props.paper, style)}
        shortcut={Keyboard.Shortcut.Common.Copy}
      />
      <Action.Paste
        title={`Paste ${CITATION_STYLE_NAMES[style]} Citation`}
        content={formatCitation(props.paper, style)}
        shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
      />
      <ActionPanel.Submenu
        title="Copy Citation as…"
        icon={Icon.QuoteBlock}
        shortcut={Keyboard.Shortcut.Common.CopyPath}
      >
        {CITATION_STYLES.map((item) => (
          <Action.CopyToClipboard
            key={item}
            title={CITATION_STYLE_NAMES[item]}
            content={formatCitation(props.paper, item)}
          />
        ))}
        <Action.CopyToClipboard title="In-Text Citation" content={formatInTextCitation(props.paper)} />
      </ActionPanel.Submenu>
      <ActionPanel.Submenu title="Paste Citation as…" icon={Icon.Clipboard}>
        {CITATION_STYLES.map((item) => (
          <Action.Paste key={item} title={CITATION_STYLE_NAMES[item]} content={formatCitation(props.paper, item)} />
        ))}
        <Action.Paste title="In-Text Citation" content={formatInTextCitation(props.paper)} />
      </ActionPanel.Submenu>
    </>
  );
}

export function continueUrl(): string {
  return `${APP_ORIGIN}/academic-chat`;
}

// Opens the ChatAcademia web app with the text on the clipboard, ready to
// paste into a new chat.
export function ContinueInChatAcademiaAction(props: { text: string; title?: string }) {
  return (
    <Action
      title={props.title ?? "Continue in ChatAcademia"}
      icon={Icon.Bubble}
      shortcut={Keyboard.Shortcut.Common.OpenWith}
      onAction={async () => {
        await Clipboard.copy(props.text);
        await open(continueUrl());
        await showHUD("Copied: paste it into your ChatAcademia chat");
      }}
    />
  );
}

export function paperPrompt(paper: Paper): string {
  const parts = [
    `Help me with this paper: "${paper.title}"`,
    paper.authors.length
      ? `Authors: ${paper.authors.slice(0, 6).join(", ")}${paper.authors.length > 6 ? " et al." : ""}`
      : "",
    paper.year ? `Year: ${paper.year}` : "",
    paper.doi ? `DOI: ${paper.doi}` : `Link: ${paper.url}`,
  ];
  return parts.filter(Boolean).join("\n");
}

export function PaperActions(props: {
  paper: Paper;
  saved?: boolean;
  onSavedChange?: () => void;
  extra?: ReactNode;
  onToggleDetail?: () => void;
}) {
  const { paper } = props;
  return (
    <ActionPanel title={paper.title}>
      <ActionPanel.Section>
        <Action.OpenInBrowser title="Open Paper" url={paper.url} />
        <CitationActions paper={paper} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {paper.doi && (
          <Action.OpenInBrowser
            title="Open DOI"
            icon={Icon.Link}
            url={doiUrl(paper.doi)}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
          />
        )}
        {paper.pdfUrl && (
          <Action.OpenInBrowser
            title="Open PDF"
            icon={Icon.Document}
            url={paper.pdfUrl}
            shortcut={{ modifiers: ["cmd", "opt"], key: "p" }}
          />
        )}
        {paper.doi && (
          <Action.CopyToClipboard
            title="Copy DOI"
            content={paper.doi}
            shortcut={{ modifiers: ["cmd", "opt"], key: "d" }}
          />
        )}
        <Action.CopyToClipboard title="Copy Title" content={paper.title} shortcut={{ modifiers: ["cmd"], key: "t" }} />
        <Action.CopyToClipboard
          title="Copy Link"
          content={paper.url}
          shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
        />
        {paper.abstract && (
          <Action.CopyToClipboard
            title="Copy Abstract"
            content={paper.abstract}
            shortcut={{ modifiers: ["cmd", "opt"], key: "a" }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {props.saved ? (
          <Action
            title="Remove from Saved Papers"
            icon={Icon.MinusCircle}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={async () => {
              if (
                !(await confirmDelete(
                  "Remove from saved papers?",
                  `“${paper.title}” is removed from Raycast on this Mac.`,
                ))
              )
                return;
              await removeSavedPaper(paper);
              await showToast({ style: Toast.Style.Success, title: "Removed from saved papers" });
              props.onSavedChange?.();
            }}
          />
        ) : (
          <Action
            title="Save Paper"
            icon={Icon.Bookmark}
            shortcut={Keyboard.Shortcut.Common.Save}
            onAction={async () => {
              const added = await savePaper(paper);
              await showToast({ style: Toast.Style.Success, title: added ? "Paper saved" : "Already saved" });
              props.onSavedChange?.();
            }}
          />
        )}
        {props.onToggleDetail && (
          <Action
            title="Toggle Details"
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "i" }}
            onAction={props.onToggleDetail}
          />
        )}
        <ContinueInChatAcademiaAction text={paperPrompt(paper)} />
        {props.extra}
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export function paperMarkdown(paper: Paper): string {
  const authors = paper.authors.length
    ? paper.authors.slice(0, 12).join(", ") +
      (paper.authors.length > 12 ? ` and ${paper.authors.length - 12} more` : "")
    : "Unknown authors";
  return [
    `## ${paper.title.replace(/([#*_`])/g, "\\$1")}`,
    `*${authors}*${paper.year ? ` · ${paper.year}` : ""}`,
    paper.abstract ? paper.abstract : "_No abstract available from this source. Open the paper to read more._",
  ].join("\n\n");
}

export const PROVIDER_NAMES: Record<string, string> = {
  pubmed: "PubMed",
  openalex: "OpenAlex",
  crossref: "Crossref",
  arxiv: "arXiv",
  "semantic-scholar": "Semantic Scholar",
  "europe-pmc": "Europe PMC",
  eric: "ERIC",
  "google-scholar": "Google Scholar",
  "grants-gov": "Grants.gov",
  "nih-reporter": "NIH RePORTER",
  cordis: "CORDIS",
  ukri: "UKRI",
};
