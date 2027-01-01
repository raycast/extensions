import { Action, Alert, Icon, List, Toast, confirmAlert, showToast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { PROVIDER_NAMES, PaperActions, paperMarkdown, preferredStyle } from "./components/paper-actions";
import { CITATION_STYLES, CITATION_STYLE_NAMES, formatBibliography } from "./lib/citation";
import { ErrorEmptyView } from "./lib/feedback";
import { clearSavedPapers, getSavedPapers } from "./lib/storage";

export default function SavedPapers() {
  const { data, error, isLoading, revalidate } = usePromise(getSavedPapers);
  const [showingDetail, setShowingDetail] = useState(true);
  const papers = data ?? [];
  const style = preferredStyle();
  const bibliography = (format: (typeof CITATION_STYLES)[number]) => formatBibliography(papers, format);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showingDetail && papers.length > 0}
      searchBarPlaceholder="Filter saved papers"
    >
      {error && !isLoading ? (
        <ErrorEmptyView error={error} onRetry={revalidate} title="Could not read saved papers" />
      ) : (
        <List.EmptyView
          icon={Icon.Bookmark}
          title="No saved papers"
          description="Press ⌘S on a result in Search Papers or Verify Citations to save it here."
        />
      )}
      {papers.map((paper) => (
        <List.Item
          key={paper.id}
          icon={Icon.Bookmark}
          title={paper.title}
          keywords={[...paper.authors, paper.doi ?? "", String(paper.year ?? "")]}
          accessories={
            showingDetail
              ? [{ text: paper.year ? String(paper.year) : "n.d." }]
              : [{ tag: PROVIDER_NAMES[paper.provider] ?? paper.provider }, { date: new Date(paper.savedAt) }]
          }
          detail={<List.Item.Detail markdown={paperMarkdown(paper)} />}
          actions={
            <PaperActions
              paper={paper}
              saved
              onSavedChange={revalidate}
              onToggleDetail={() => setShowingDetail((value) => !value)}
              extra={
                <>
                  <Action.CopyToClipboard
                    title={`Copy Bibliography (${CITATION_STYLE_NAMES[style]})`}
                    icon={Icon.List}
                    content={bibliography(style)}
                    shortcut={{ modifiers: ["cmd", "opt"], key: "b" }}
                  />
                  <Action.CopyToClipboard
                    title="Copy All as BibTeX"
                    icon={Icon.Code}
                    content={bibliography("bibtex")}
                  />
                  <Action.CopyToClipboard title="Copy All as RIS" icon={Icon.Code} content={bibliography("ris")} />
                  <Action
                    title="Clear Saved Papers"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                    onAction={async () => {
                      if (
                        await confirmAlert({
                          title: "Clear all saved papers?",
                          message: "This removes them from Raycast on this Mac.",
                          primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
                        })
                      ) {
                        await clearSavedPapers();
                        await showToast({ style: Toast.Style.Success, title: "Saved papers cleared" });
                        revalidate();
                      }
                    }}
                  />
                </>
              }
            />
          }
        />
      ))}
    </List>
  );
}
