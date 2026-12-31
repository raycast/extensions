import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  confirmAlert,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import type { Cheatsheet, CheatsheetDraft, FieldErrors } from "../domain/types";
import { RevisionConflictError, RecordNotFoundError } from "../storage/cheatsheetRepository";
import { cheatsheetRepository } from "../storage/raycastRepository";
import { comparableText, validateInput } from "../domain/validation";
import { showFailure, showSuccess } from "./notifications";

export interface SaveOutcome {
  record: Cheatsheet;
  unchanged: boolean;
}

interface FormValues {
  title: string;
  description: string;
  category: string;
  markdown: string;
}

const NO_CATEGORY = "__none__";
const NEW_CATEGORY = "__new__";
const CATEGORY_OPTION_PREFIX = "category:";

interface CheatsheetFormProps {
  mode: "create" | "edit";
  record?: Cheatsheet;
  initialDraft?: CheatsheetDraft;
  isRoot?: boolean;
  onSaved: (outcome: SaveOutcome) => void | Promise<void>;
}

export function CheatsheetForm({ mode, record, initialDraft, isRoot = false, onSaved }: CheatsheetFormProps) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState(record?.title ?? initialDraft?.title ?? "");
  const [description, setDescription] = useState(record?.description ?? initialDraft?.description ?? "");
  const [category, setCategory] = useState(record?.category ?? initialDraft?.category ?? "");
  const [knownCategories, setKnownCategories] = useState<string[]>([]);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [markdown, setMarkdown] = useState(record?.markdown ?? initialDraft?.markdown ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [conflict, setConflict] = useState<Cheatsheet | null>(null);
  const [revision, setRevision] = useState(record?.revision ?? 0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const snapshot = await cheatsheetRepository.loadLibrary();
        if (cancelled) {
          return;
        }
        const categories = new Map<string, string>();
        for (const item of snapshot.records) {
          if (item.category) {
            const key = comparableText(item.category);
            if (!categories.has(key)) {
              categories.set(key, item.category);
            }
          }
        }
        setKnownCategories([...categories.values()].sort((left, right) => left.localeCompare(right)));
      } catch {
        // Category suggestions are optional; the form still works without them.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const categoryChoices = useMemo(() => {
    const categories = new Map<string, string>();
    for (const existing of knownCategories) {
      categories.set(comparableText(existing), existing);
    }
    if (category) {
      categories.set(comparableText(category), category);
    }
    return [...categories.entries()]
      .map(([key, title]) => ({ value: `${CATEGORY_OPTION_PREFIX}${key}`, title }))
      .sort((left, right) => left.title.localeCompare(right.title));
  }, [category, knownCategories]);

  const effectiveCategory = isCreatingCategory ? newCategory : category;
  const categoryDropdownValue = isCreatingCategory
    ? NEW_CATEGORY
    : category
      ? `${CATEGORY_OPTION_PREFIX}${comparableText(category)}`
      : NO_CATEGORY;

  async function persistDraft(draft: CheatsheetDraft, overwrite = false): Promise<SaveOutcome> {
    if (mode === "create") {
      return { record: await cheatsheetRepository.create(draft), unchanged: false };
    }
    if (!record) {
      throw new Error("This edit form is missing its cheatsheet.");
    }
    if (overwrite) {
      const result = await cheatsheetRepository.overwrite(record.id, draft);
      return { record: result.record, unchanged: result.status === "unchanged" };
    }
    const result = await cheatsheetRepository.update(record.id, draft, revision);
    return { record: result.record, unchanged: result.status === "unchanged" };
  }

  async function finishSave(outcome: SaveOutcome): Promise<void> {
    setRevision(outcome.record.revision);
    setConflict(null);
    try {
      await onSaved(outcome);
    } catch (error) {
      await showFailure("The cheatsheet was saved, but the view could not be updated", error);
    }
  }

  async function handleSubmit(values: FormValues): Promise<boolean> {
    if (isSaving) {
      return false;
    }

    if (conflict) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Resolve the edit conflict first",
        message: "Reload the latest version or explicitly choose Overwrite Latest before saving.",
      });
      return false;
    }

    const validation = validateInput({
      title: values.title,
      description: values.description,
      category: effectiveCategory,
      markdown: values.markdown,
    });
    if (!validation.ok) {
      setErrors(validation.errors);
      return false;
    }

    setErrors({});
    setIsSaving(true);
    try {
      let outcome: SaveOutcome;
      try {
        outcome = await persistDraft(validation.draft);
      } catch (error) {
        if (error instanceof RevisionConflictError) {
          setConflict(error.current);
          await showToast({
            style: Toast.Style.Failure,
            title: "This cheatsheet changed elsewhere",
            message: "Your input is still here. Reload the latest version or explicitly overwrite it.",
          });
          return false;
        }
        if (error instanceof RecordNotFoundError) {
          await showFailure("This cheatsheet no longer exists", error);
          return false;
        }
        await showFailure("Could not save cheatsheet", error);
        return false;
      }

      await finishSave(outcome);
      return true;
    } finally {
      setIsSaving(false);
    }
  }

  async function reloadLatest(): Promise<void> {
    if (!conflict || isSaving) {
      return;
    }

    const confirmed = await confirmAlert({
      title: "Reload the latest version?",
      message: "Your unsaved input will be replaced by the version currently stored in your library.",
      primaryAction: { title: "Reload Latest", style: Alert.ActionStyle.Default },
      dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
    });
    if (!confirmed) {
      return;
    }

    setTitle(conflict.title);
    setDescription(conflict.description);
    setCategory(conflict.category);
    setIsCreatingCategory(false);
    setNewCategory("");
    setMarkdown(conflict.markdown);
    setRevision(conflict.revision);
    setErrors({});
    setConflict(null);
    await showSuccess("Latest version loaded");
  }

  async function overwriteLatest(): Promise<boolean> {
    if (!conflict || isSaving) {
      return false;
    }

    const confirmed = await confirmAlert({
      title: "Overwrite the latest version?",
      message: "The newer changes stored on this device will be replaced by the input in this form.",
      primaryAction: { title: "Overwrite Latest", style: Alert.ActionStyle.Destructive },
      dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
    });
    if (!confirmed) {
      return false;
    }

    const validation = validateInput({ title, description, category: effectiveCategory, markdown });
    if (!validation.ok) {
      setErrors(validation.errors);
      return false;
    }

    setIsSaving(true);
    try {
      let outcome: SaveOutcome;
      try {
        outcome = await persistDraft(validation.draft, true);
      } catch (error) {
        await showFailure("Could not overwrite cheatsheet", error);
        return false;
      }

      await finishSave(outcome);
      return true;
    } finally {
      setIsSaving(false);
    }
  }

  const formTitle = mode === "create" ? "New Cheatsheet" : "Edit Cheatsheet";

  async function copyMarkdown(): Promise<void> {
    try {
      await Clipboard.copy(markdown);
      await showSuccess("Markdown copied", "The Markdown currently in this form is on your clipboard.");
    } catch (error) {
      await showFailure("Could not copy Markdown", error);
    }
  }

  return (
    <Form
      navigationTitle={isRoot ? undefined : formTitle}
      isLoading={isSaving}
      actions={
        <ActionPanel>
          <Action.SubmitForm<FormValues>
            title={mode === "create" ? "Save Cheatsheet" : "Save Changes"}
            icon={Icon.Check}
            shortcut={Keyboard.Shortcut.Common.Save}
            onSubmit={handleSubmit}
          />
          {conflict && (
            <ActionPanel.Section title="Edit conflict">
              <Action title="Reload Latest" icon={Icon.ArrowCounterClockwise} onAction={reloadLatest} />
              <Action
                title="Overwrite Latest"
                icon={Icon.Warning}
                style={Action.Style.Destructive}
                onAction={overwriteLatest}
              />
            </ActionPanel.Section>
          )}
          <ActionPanel.Section>
            <Action title="Copy Markdown" icon={Icon.CopyClipboard} onAction={copyMarkdown} />
            <Action title="Cancel" icon={Icon.XMarkCircle} onAction={pop} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      {conflict && (
        <Form.Description
          title="Edit conflict"
          text="This cheatsheet changed after you opened the editor. Save is paused so the newer version will not be overwritten silently. Reload it or explicitly choose Overwrite Latest."
        />
      )}
      <Form.TextField
        id="title"
        title="Title"
        placeholder="A short name for this cheatsheet"
        info="Required. Titles may be the same; every cheatsheet keeps its own identity."
        value={title}
        error={errors.title}
        autoFocus
        onChange={(value) => {
          setTitle(value);
          if (errors.title) {
            setErrors((current) => ({ ...current, title: undefined }));
          }
        }}
      />
      <Form.TextArea
        id="markdown"
        title="Content"
        placeholder="Enter cheatsheet content (Markdown supported)"
        info="Required. Plain text is saved exactly as entered; previews never change it."
        enableMarkdown={false}
        value={markdown}
        error={errors.markdown}
        onChange={(value) => {
          setMarkdown(value);
          if (errors.markdown) {
            setErrors((current) => ({ ...current, markdown: undefined }));
          }
        }}
      />
      <Form.TextField
        id="description"
        title="Description"
        placeholder="What is this cheatsheet about?"
        info="Optional. A short note shown under the title in the list."
        value={description}
        error={errors.description}
        onChange={(value) => {
          setDescription(value);
          if (errors.description) {
            setErrors((current) => ({ ...current, description: undefined }));
          }
        }}
      />
      <Form.Dropdown
        id="category"
        title="Category"
        info="Optional. Used to group and filter cheatsheets in the list."
        value={categoryDropdownValue}
        error={isCreatingCategory ? undefined : errors.category}
        onChange={(value) => {
          if (errors.category) {
            setErrors((current) => ({ ...current, category: undefined }));
          }
          if (value === NEW_CATEGORY) {
            setIsCreatingCategory(true);
            setNewCategory("");
            return;
          }
          setIsCreatingCategory(false);
          setNewCategory("");
          if (value === NO_CATEGORY) {
            setCategory("");
            return;
          }
          const choice = categoryChoices.find((item) => item.value === value);
          setCategory(choice?.title ?? "");
        }}
      >
        <Form.Dropdown.Item value={NO_CATEGORY} title="None" icon={Icon.Circle} />
        {categoryChoices.map((choice) => (
          <Form.Dropdown.Item key={choice.value} value={choice.value} title={choice.title} icon={Icon.Folder} />
        ))}
        <Form.Dropdown.Item value={NEW_CATEGORY} title="New Category…" icon={Icon.Plus} />
      </Form.Dropdown>
      {isCreatingCategory && (
        <Form.TextField
          id="new-category"
          title="New Category"
          placeholder="Enter a category name"
          info="Optional. Leave empty to save without a category."
          value={newCategory}
          error={errors.category}
          onChange={(value) => {
            setNewCategory(value);
            if (errors.category) {
              setErrors((current) => ({ ...current, category: undefined }));
            }
          }}
        />
      )}
    </Form>
  );
}
