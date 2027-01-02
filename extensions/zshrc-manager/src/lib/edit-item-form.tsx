import { Form, ActionPanel, Action, Icon, showToast, Toast, useNavigation, confirmAlert, Alert } from "@raycast/api";
import { useForm, showFailureToast } from "@raycast/utils";
import { useState, useEffect, useRef } from "react";
import { readZshrcFileRaw, writeZshrcFile, checkZshrcAccess, getZshrcPath, readZshrcFile } from "./zsh";
import { clearCache } from "./cache";
import { computeContentRevision, toLogicalSections } from "./parse-zshrc";
import { saveToHistory } from "./history";
import { log } from "../utils/logger";
import { validateStructure } from "../utils/validation";
import { SaveCancelledError, getUserFriendlyErrorMessage } from "../utils/errors";
import {
  computeDeletedContent,
  computeUpdatedContent,
  ScopedTargetError,
  type EditItemConfig,
} from "./edit-item-write";
import { DiffPreviewView } from "./edit-item-preview";
import { DisambiguateTargetView } from "./disambiguate";

// Re-exported so existing callers keep importing the config type from here
export type { EditItemConfig } from "./edit-item-write";

interface EditItemFormProps {
  /** Existing key value (for editing) */
  existingKey?: string | undefined;
  /** Existing value (for editing) */
  existingValue?: string | undefined;
  /** Section where this item belongs */
  sectionLabel?: string | undefined;
  /** 0-based instance of the section label when the same label appears more than once */
  sectionOccurrence?: number | undefined;
  /** Exact 1-based physical line number of the definition being edited */
  lineNumber?: number | undefined;
  /** SHA-256 content revision when the item was loaded */
  fileRevision?: string | undefined;
  /** Callback when item is saved */
  onSave?: (() => void) | undefined;
  /** Configuration for the form */
  config: EditItemConfig;
}

/**
 * Writes the updated content, invalidates the cache, verifies the write by
 * re-reading, and records history only after verification succeeds. The
 * history entry stores `previousContent` — the pre-change snapshot — so
 * undo restores the state before this write.
 */
async function persistAndVerify(
  updatedContent: string,
  previousContent: string,
  historyLabel: string,
  logContext: string,
): Promise<void> {
  await writeZshrcFile(updatedContent, { expectedRevision: computeContentRevision(previousContent) });
  clearCache(getZshrcPath());
  const verify = await readZshrcFileRaw();
  if (verify !== updatedContent) {
    log.edit.error(`Write verification failed for ${logContext}`);
    throw new Error("Write verification failed: content mismatch after save");
  }
  await saveToHistory(historyLabel, previousContent);
}

/**
 * Generic form component for creating or editing zshrc items (aliases, exports, etc.)
 *
 * This component provides a reusable form interface for managing zshrc configuration items.
 * It handles both creation and editing of items, with support for:
 * - Section-based organization
 * - Validation of key/value pairs
 * - Atomic file writes with verification
 * - Section creation and item movement
 *
 * The content each save produces is computed by the pure functions in
 * `edit-item-write.ts`, shared with the diff preview.
 *
 * @param existingKey - Existing key value (for editing mode)
 * @param existingValue - Existing value (for editing mode)
 * @param sectionLabel - Section where this item belongs
 * @param onSave - Callback invoked after successful save
 * @param config - Configuration object defining item-specific behavior
 */
export default function EditItemForm({
  existingKey,
  existingValue,
  sectionLabel,
  sectionOccurrence,
  lineNumber,
  fileRevision,
  onSave,
  config,
}: EditItemFormProps) {
  const { pop, push } = useNavigation();
  const isEditing = !!existingKey;
  // Initialize sections with sectionLabel if it exists to avoid dropdown value mismatch
  const [sections, setSections] = useState<string[]>(sectionLabel ? [sectionLabel] : []);
  const [isLoadingSections, setIsLoadingSections] = useState(true);
  const [readOnlyReason, setReadOnlyReason] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    checkZshrcAccess()
      .then((info) => {
        if (!cancelled) {
          setReadOnlyReason(!info.writable && info.reason ? info.reason : null);
        }
      })
      .catch(() => {
        // Ignore diagnostic failure on mount; save path still enforces access checks
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load sections for dropdown
  useEffect(() => {
    const loadSections = async () => {
      try {
        const content = await readZshrcFile();
        const logicalSections = toLogicalSections(content);
        const sectionNames = logicalSections.map((s) => s.label).filter((name) => name !== "Unlabeled");
        const uniqueSections = Array.from(new Set(sectionNames));

        // If editing and sectionLabel exists but isn't in the detected sections, add it
        // This handles cases where a section exists but wasn't detected properly
        if (sectionLabel && !uniqueSections.includes(sectionLabel)) {
          uniqueSections.push(sectionLabel);
        }

        setSections(uniqueSections.sort());
      } catch {
        // If loading fails, continue with empty sections
        // Still add sectionLabel if it exists
        if (sectionLabel) {
          setSections([sectionLabel]);
        }
      } finally {
        setIsLoadingSections(false);
      }
    };
    loadSections();
  }, [sectionLabel]);

  const { itemProps, handleSubmit } = useForm({
    initialValues: {
      key: existingKey || "",
      value: existingValue || "",
      section: sectionLabel || "Uncategorized",
      newSectionName: "",
    },
    onSubmit: async (values) => {
      if (isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      try {
        const key = values.key?.trim() || "";
        const value = values.value?.trim() || "";
        const selectedSection = values.section?.trim() || "Uncategorized";
        const newSectionName = values.newSectionName?.trim() || "";

        if (!key || !value) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Validation Error",
            message: `Both ${config.keyLabel.toLowerCase()} and ${config.valueLabel.toLowerCase()} are required`,
          });
          return;
        }

        // Validate structural integrity
        const validation = validateStructure(value);
        if (validation.warnings.length > 0) {
          const confirmed = await confirmAlert({
            title: "Structural Warnings Detected",
            message: `The following potential issues were found:\n\n${validation.warnings.map((w) => `• ${w}`).join("\n")}\n\nDo you want to save anyway?`,
            primaryAction: {
              title: "Save Anyway",
              style: Alert.ActionStyle.Default,
            },
            dismissAction: {
              title: "Cancel",
            },
          });

          if (!confirmed) {
            return;
          }
        }

        // Determine the actual section to use
        let targetSection: string;
        if (selectedSection === "New Section") {
          if (!newSectionName) {
            await showToast({
              style: Toast.Style.Failure,
              title: "Validation Error",
              message: "Please provide a name for the new section",
            });
            return;
          }
          targetSection = newSectionName;
        } else {
          targetSection = selectedSection;
        }

        const initialSection = sectionLabel || "Uncategorized";
        const userChangedSection = selectedSection !== initialSection;

        const applyUpdate = async (overrideTarget?: {
          originalSection: string;
          lineNumber: number;
          expectedRevision: string;
        }) => {
          const zshrcContent = await readZshrcFileRaw();
          const effectiveOriginalSection = overrideTarget?.originalSection ?? sectionLabel;
          // When updating via the disambiguation chooser and the user did not
          // change the Section dropdown, update the chosen line in place rather
          // than silently moving it to the old section or creating `# --- Unlabeled --- #`.
          const effectiveTargetSection =
            overrideTarget && !userChangedSection ? overrideTarget.originalSection : targetSection;
          const updatedContent = computeUpdatedContent(zshrcContent, {
            config,
            key,
            value,
            targetSection: effectiveTargetSection,
            isEditing,
            existingKey,
            originalSection: effectiveOriginalSection,
            sectionOccurrence,
            lineNumber: overrideTarget?.lineNumber ?? lineNumber,
            expectedRevision: overrideTarget?.expectedRevision ?? fileRevision,
          });

          if (isEditing) {
            const moved = effectiveOriginalSection !== effectiveTargetSection;
            log.edit.info(
              moved
                ? `Updating ${config.itemType} "${key}" and moving to section "${effectiveTargetSection}"`
                : `Updating ${config.itemType} "${key}" in place`,
            );
            await persistAndVerify(
              updatedContent,
              zshrcContent,
              moved
                ? `Update ${config.itemType} "${key}" (move to ${effectiveTargetSection})`
                : `Update ${config.itemType} "${key}"`,
              `${config.itemType} "${key}"`,
            );
            log.edit.info(`Successfully updated ${config.itemType} "${key}"`);

            await showToast({
              style: Toast.Style.Success,
              title: `${config.itemTypeCapitalized} Updated`,
              message: moved
                ? `Updated ${config.itemType} "${key}" and moved to "${effectiveTargetSection}"`
                : `Updated ${config.itemType} "${key}"`,
            });
          } else {
            log.edit.info(`Adding new ${config.itemType} "${key}" to section "${effectiveTargetSection}"`);
            await persistAndVerify(
              updatedContent,
              zshrcContent,
              `Add ${config.itemType} "${key}"`,
              `new ${config.itemType} "${key}"`,
            );
            log.edit.info(`Successfully added ${config.itemType} "${key}"`);

            await showToast({
              style: Toast.Style.Success,
              title: `${config.itemTypeCapitalized} Added`,
              message: `Added ${config.itemType} "${key}"`,
            });
          }

          onSave?.();
          pop();
        };

        try {
          await applyUpdate();
        } catch (error) {
          if (error instanceof SaveCancelledError) {
            return; // user cancelled from the validation dialog — stay on the form
          }
          if (
            isEditing &&
            existingKey &&
            error instanceof ScopedTargetError &&
            (error.reason === "ambiguous" || error.reason === "stale") &&
            error.candidates.length > 0 &&
            error.currentRevision
          ) {
            if (error.reason === "stale") {
              onSave?.();
            }
            push(
              <DisambiguateTargetView
                title={`Choose ${config.itemTypeCapitalized} to Update: ${existingKey}`}
                actionLabel={`Update This ${config.itemTypeCapitalized}`}
                reason={error.reason}
                itemName={existingKey}
                itemType={config.itemType === "export" ? "export" : "alias"}
                candidates={error.candidates}
                freshRevision={error.currentRevision}
                onRefresh={onSave}
                onSelect={async (candidate, freshRevision) => {
                  await applyUpdate({
                    originalSection: candidate.section,
                    lineNumber: candidate.lineNumber,
                    expectedRevision: freshRevision,
                  });
                }}
              />,
            );
            return;
          }
          if (error instanceof ScopedTargetError && error.reason === "stale") {
            onSave?.();
          }
          await showFailureToast(error, {
            title: "Error",
            message: getUserFriendlyErrorMessage(error),
          });
        }
      } finally {
        isSubmittingRef.current = false;
      }
    },
    validation: {
      key: (value) => {
        if (!value?.trim()) return `${config.keyLabel} is required`;
        if (!config.keyPattern.test(value.trim())) {
          return config.keyValidationError;
        }
        return undefined;
      },
      value: (value) => {
        if (!value?.trim()) return `${config.valueLabel} is required`;
        return undefined;
      },
    },
  });

  const handleDelete = async () => {
    if (!isEditing || !existingKey) return;

    const applyDelete = async (overrideTarget?: {
      sectionLabel: string;
      lineNumber: number;
      expectedRevision: string;
    }) => {
      const zshrcContent = await readZshrcFileRaw();
      const updatedContent = computeDeletedContent(zshrcContent, {
        config,
        existingKey,
        sectionLabel: overrideTarget?.sectionLabel ?? sectionLabel,
        sectionOccurrence,
        lineNumber: overrideTarget?.lineNumber ?? lineNumber,
        expectedRevision: overrideTarget?.expectedRevision ?? fileRevision,
      });

      log.edit.info(`Deleting ${config.itemType} "${existingKey}"`);
      await persistAndVerify(
        updatedContent,
        zshrcContent,
        `Delete ${config.itemType} "${existingKey}"`,
        `delete of ${config.itemType} "${existingKey}"`,
      );
      log.edit.info(`Successfully deleted ${config.itemType} "${existingKey}"`);

      await showToast({
        style: Toast.Style.Success,
        title: `${config.itemTypeCapitalized} Deleted`,
        message: `Deleted ${config.itemType} "${existingKey}"`,
      });

      onSave?.();
      pop();
    };

    try {
      await applyDelete();
    } catch (error) {
      if (error instanceof SaveCancelledError) {
        return;
      }
      if (
        error instanceof ScopedTargetError &&
        (error.reason === "ambiguous" || error.reason === "stale") &&
        error.candidates.length > 0 &&
        error.currentRevision
      ) {
        if (error.reason === "stale") {
          onSave?.();
        }
        push(
          <DisambiguateTargetView
            title={`Choose ${config.itemTypeCapitalized} to Delete: ${existingKey}`}
            actionLabel={`Delete This ${config.itemTypeCapitalized}`}
            destructive={true}
            reason={error.reason}
            itemName={existingKey}
            itemType={config.itemType === "export" ? "export" : "alias"}
            candidates={error.candidates}
            freshRevision={error.currentRevision}
            onRefresh={onSave}
            onSelect={async (candidate, freshRevision) => {
              await applyDelete({
                sectionLabel: candidate.section,
                lineNumber: candidate.lineNumber,
                expectedRevision: freshRevision,
              });
            }}
          />,
        );
        return;
      }
      if (error instanceof ScopedTargetError && error.reason === "stale") {
        onSave?.();
      }
      log.edit.error(`Failed to delete ${config.itemType}: ${error instanceof Error ? error.message : String(error)}`);
      await showFailureToast(error, {
        title: "Error",
        message: getUserFriendlyErrorMessage(error),
      });
    }
  };

  return (
    <Form
      navigationTitle={
        isEditing ? `Edit ${config.itemTypeCapitalized}: ${existingKey}` : `Add New ${config.itemTypeCapitalized}`
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={isEditing ? `Update ${config.itemTypeCapitalized}` : `Add ${config.itemTypeCapitalized}`}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          {isEditing && (
            <Action
              title={`Delete ${config.itemTypeCapitalized}`}
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={handleDelete}
            />
          )}
          <Action.Push
            title="Preview Changes"
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            target={
              <DiffPreviewView
                existingKey={existingKey}
                sectionOccurrence={sectionOccurrence}
                lineNumber={lineNumber}
                fileRevision={fileRevision}
                currentKey={itemProps.key.value || ""}
                currentValue={itemProps.value.value || ""}
                currentSection={itemProps.section.value || "Uncategorized"}
                newSectionName={itemProps.newSectionName?.value || ""}
                originalSection={sectionLabel}
                config={config}
                isEditing={isEditing}
              />
            }
          />
          <Action
            title="Test File Access"
            icon={Icon.Terminal}
            onAction={async () => {
              const info = await checkZshrcAccess();
              const statusLine = `exists: ${info.exists} | readable: ${info.readable} | writable: ${info.writable}`;
              await showToast({
                style: info.writable ? Toast.Style.Success : Toast.Style.Failure,
                title: "Zshrc File Access",
                message: info.reason ? `${info.path}\n${statusLine}\n${info.reason}` : `${info.path}\n${statusLine}`,
              });
            }}
          />
          <Action.Open title="Open ~/.Zshrc" target={getZshrcPath()} icon={Icon.Document} />
        </ActionPanel>
      }
    >
      {readOnlyReason && <Form.Description title="Read-Only Config" text={readOnlyReason} />}

      <Form.TextField {...itemProps.key} title={config.keyLabel} placeholder={config.keyPlaceholder} />

      <Form.TextField {...itemProps.value} title={config.valueLabel} placeholder={config.valuePlaceholder} />

      <Form.Dropdown {...itemProps.section} title="Section" isLoading={isLoadingSections}>
        <Form.Dropdown.Item value="Uncategorized" title="Uncategorized" />
        {sections.map((section) => (
          <Form.Dropdown.Item key={section} value={section} title={section} />
        ))}
        <Form.Dropdown.Item value="New Section" title="➕ New Section" />
      </Form.Dropdown>

      {itemProps.section.value === "New Section" && (
        <Form.TextField {...itemProps.newSectionName} title="New Section Name" placeholder="e.g., My Custom Section" />
      )}
    </Form>
  );
}
