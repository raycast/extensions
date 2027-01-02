/**
 * Disambiguation chooser pushed when an edit or delete cannot proceed
 * automatically because the file changed on disk (stale revision) or multiple
 * matching definitions exist without an exact line target.
 *
 * Secret export values (including secret assignments on compound lines and
 * short secrets followed by comments) stay masked by default so choosing
 * between duplicates never exposes plaintext credentials on screen.
 */

import { Action, ActionPanel, Color, Icon, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef, useState } from "react";
import { truncateValueMiddle } from "../utils/formatters";
import { hasSecretAssignment, isSecretName, maskAllSecretsInLine } from "../utils/secrets";
import { getUserFriendlyErrorMessage, SaveCancelledError } from "../utils/errors";
import { ScopedTargetError } from "./edit-item-write";
import type { ScopedCandidate } from "./scoped-replace";

export interface DisambiguateTargetProps {
  /** Navigation title shown at the top of the chooser */
  title: string;
  /** Primary action label (e.g. "Update This Definition" or "Delete This Definition") */
  actionLabel: string;
  /** Style primary action as destructive for delete flows */
  destructive?: boolean;
  /** Why disambiguation was required */
  reason: "ambiguous" | "stale";
  /** Name of the alias or export variable being targeted */
  itemName: string;
  /** Item kind (controls secret masking for exports) */
  itemType: "alias" | "export";
  /** Live candidate definitions read from disk */
  candidates: readonly ScopedCandidate[];
  /** SHA-256 revision of the file when `candidates` were read */
  freshRevision: string;
  /** Optional callback to refresh the caller's list when candidates disappear or refresh */
  onRefresh?: (() => void) | undefined;
  /**
   * Executes the pending edit or delete against the explicitly chosen
   * candidate line and revision. Should throw on failure so the chooser stays
   * open (or refreshes its candidate list on a subsequent stale revision).
   */
  onSelect: (candidate: ScopedCandidate, freshRevision: string) => Promise<void>;
}

/**
 * Formats a candidate definition line for safe on-screen display.
 * Masks every secret-named assignment on the line (including compound exports
 * and short secrets with trailing comments) unless explicitly revealed.
 */
export function formatCandidatePreview(
  rawLine: string,
  itemName: string,
  itemType: "alias" | "export",
  revealed = false,
): string {
  const trimmed = rawLine.trim();
  if (revealed) {
    return trimmed;
  }
  if (hasSecretAssignment(trimmed) || (itemType === "export" && isSecretName(itemName))) {
    return maskAllSecretsInLine(trimmed);
  }
  return trimmed;
}

/**
 * List chooser for picking the exact definition line when an edit or delete is
 * ambiguous or stale. Uses a synchronous lock to prevent concurrent re-entry
 * and refreshes its own candidates if the file changes again while open.
 */
export function DisambiguateTargetView({
  title,
  actionLabel,
  destructive = false,
  reason,
  itemName,
  itemType,
  candidates,
  freshRevision,
  onRefresh,
  onSelect,
}: DisambiguateTargetProps) {
  const { pop } = useNavigation();
  const [liveCandidates, setLiveCandidates] = useState<readonly ScopedCandidate[]>(candidates);
  const [liveRevision, setLiveRevision] = useState<string>(freshRevision);
  const [liveReason, setLiveReason] = useState<"ambiguous" | "stale">(reason);
  const [revealedLines, setRevealedLines] = useState<ReadonlySet<number>>(new Set());
  const [isApplying, setIsApplying] = useState(false);
  const applyingRef = useRef(false);

  const sectionSubtitle =
    liveReason === "stale"
      ? "File changed on disk — choose which definition to target"
      : "Multiple definitions found — choose which one to target";

  const toggleReveal = (lineNumber: number) => {
    setRevealedLines((prev) => {
      const next = new Set(prev);
      if (next.has(lineNumber)) {
        next.delete(lineNumber);
      } else {
        next.add(lineNumber);
      }
      return next;
    });
  };

  const handleSelect = async (candidate: ScopedCandidate) => {
    if (applyingRef.current) return;
    applyingRef.current = true;
    setIsApplying(true);
    try {
      await onSelect(candidate, liveRevision);
      pop();
    } catch (error) {
      if (error instanceof SaveCancelledError) {
        return;
      }
      if (error instanceof ScopedTargetError && error.reason === "stale") {
        onRefresh?.();
        if (error.candidates.length > 0 && error.currentRevision) {
          setLiveCandidates(error.candidates);
          setLiveRevision(error.currentRevision);
          setLiveReason("stale");
          setRevealedLines(new Set());
          await showToast({
            style: Toast.Style.Failure,
            title: "File Changed Again",
            message: "Updated the list from disk — select the definition again",
          });
          return;
        }
        await showFailureToast(error, {
          title: "Definition No Longer Present",
          message: getUserFriendlyErrorMessage(error),
        });
        pop();
        return;
      }
      await showFailureToast(error, {
        title: "Error",
        message: getUserFriendlyErrorMessage(error),
      });
    } finally {
      applyingRef.current = false;
      setIsApplying(false);
    }
  };

  const sectionTitle = `${liveCandidates.length} Matching ${liveCandidates.length === 1 ? "Definition" : "Definitions"}`;

  return (
    <List
      navigationTitle={title}
      searchBarPlaceholder="Filter matching definitions by section or line..."
      isLoading={isApplying}
      isShowingDetail={true}
    >
      <List.Section title={sectionTitle} subtitle={sectionSubtitle}>
        {liveCandidates.map((candidate) => {
          const rowSecret = (itemType === "export" && isSecretName(itemName)) || hasSecretAssignment(candidate.rawLine);
          const revealed = revealedLines.has(candidate.lineNumber);
          const preview = formatCandidatePreview(candidate.rawLine, itemName, itemType, revealed);
          const accessories: List.Item.Accessory[] = [{ text: candidate.section, tooltip: "Section" }];
          if (rowSecret) {
            accessories.unshift({
              icon: { source: Icon.Lock, tintColor: Color.Red },
              tooltip: revealed ? "Secret — value revealed" : "Secret — value masked",
            });
          }

          return (
            <List.Item
              key={`${candidate.lineNumber}-${candidate.section}`}
              title={`Line ${candidate.lineNumber}`}
              subtitle={truncateValueMiddle(preview, 60)}
              keywords={
                rowSecret
                  ? [String(candidate.lineNumber), candidate.section, itemName]
                  : [String(candidate.lineNumber), candidate.section, itemName, candidate.rawLine]
              }
              icon={
                destructive
                  ? { source: Icon.Trash, tintColor: Color.Red }
                  : { source: Icon.Pencil, tintColor: Color.Blue }
              }
              accessories={accessories}
              detail={
                <List.Item.Detail
                  markdown={`\`\`\`zsh\n${preview}\n\`\`\``}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Label title="Line" text={`Line ${candidate.lineNumber}`} />
                      <List.Item.Detail.Metadata.Label title="Section" text={candidate.section} icon={Icon.Folder} />
                      {rowSecret && (
                        <List.Item.Detail.Metadata.TagList title="Sensitivity">
                          <List.Item.Detail.Metadata.TagList.Item text="Secret" color={Color.Red} icon={Icon.Lock} />
                        </List.Item.Detail.Metadata.TagList>
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <Action
                    title={actionLabel}
                    icon={destructive ? Icon.Trash : Icon.Check}
                    style={destructive ? Action.Style.Destructive : Action.Style.Regular}
                    onAction={() => handleSelect(candidate)}
                  />
                  {rowSecret && (
                    <Action
                      title={revealed ? "Hide Value" : "Reveal Value"}
                      icon={revealed ? Icon.EyeDisabled : Icon.Eye}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                      onAction={() => toggleReveal(candidate.lineNumber)}
                    />
                  )}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
