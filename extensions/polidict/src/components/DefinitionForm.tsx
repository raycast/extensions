import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { createApiClient } from "../api";
import { FIELD_LIMITS, MAX_EXAMPLES_PER_DEFINITION } from "../constants";
import type { ItemDefinition, SupportedLanguage } from "../types";
import { formatRaycastError } from "../utils";
import { useUserProfile } from "../hooks";
import { invalidateUserProfileCache } from "../features/shared/query-keys";
import { formatAiQuota, isAiLimitError, isAiQuotaSpent, showAiLimitToast } from "../services/ai-quota";
import { isLongEnoughToLookUp } from "../utils/item-edits";

interface DefinitionFormProps {
  definition?: ItemDefinition;
  onSave: (definition: ItemDefinition) => void;
  text?: string;
  currentLanguage?: SupportedLanguage;
  nativeLanguageCode?: string;
  authIdentity: string;
}

export function DefinitionForm({
  definition,
  onSave,
  text,
  currentLanguage,
  nativeLanguageCode,
  authIdentity,
}: DefinitionFormProps) {
  const { pop } = useNavigation();
  const { hasServerAI, aiQuota } = useUserProfile(authIdentity);

  const [definitionText, setDefinitionText] = useState(definition?.definition ?? "");
  const [translation, setTranslation] = useState(definition?.translation ?? "");
  const [comment, setComment] = useState(definition?.comment ?? "");
  const [examplesText, setExamplesText] = useState(definition?.examples?.join("\n") ?? "");
  const [suggestingTarget, setSuggestingTarget] = useState<"EXAMPLE" | "TRANSLATION" | null>(null);

  const showEmptyTranslation = nativeLanguageCode !== currentLanguage?.languageCode;
  const canSuggestExample =
    hasServerAI && text && isLongEnoughToLookUp(text) && currentLanguage && definitionText.length > 0;
  const canSuggestTranslation =
    canSuggestExample && Boolean(nativeLanguageCode) && showEmptyTranslation && !translation.trim();

  async function handleSuggest(target: "EXAMPLE" | "TRANSLATION") {
    if (!text || !currentLanguage || suggestingTarget) return;
    if (isAiQuotaSpent(aiQuota)) {
      await showAiLimitToast();
      return;
    }

    setSuggestingTarget(target);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: target === "EXAMPLE" ? "Generating example..." : "Generating translation...",
    });

    try {
      const client = createApiClient();
      const currentDef = {
        definition: definitionText,
        translation: translation || undefined,
        comment: comment || undefined,
        examples: examplesText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      };
      const response = await client.suggestions.getSuggestion(currentLanguage, {
        text,
        definitions: [currentDef],
        suggestionTarget: { type: target, definitionIndex: 0 },
      });

      const suggested =
        target === "EXAMPLE" ? response?.definitions?.[0]?.examples?.[0] : response?.definitions?.[0]?.translation;
      if (!suggested) {
        toast.style = Toast.Style.Failure;
        toast.title = "Suggestion failed, try again";
        return;
      }

      if (target === "EXAMPLE") {
        const current = examplesText.trim();
        setExamplesText(current ? `${current}\n${suggested}` : suggested);
        toast.title = "Example added";
      } else {
        setTranslation(suggested);
        toast.title = "Translation added";
      }
      toast.style = Toast.Style.Success;
    } catch (error) {
      if (isAiLimitError(error)) {
        await showAiLimitToast(toast);
        return;
      }
      const userError = formatRaycastError(error);
      toast.style = Toast.Style.Failure;
      toast.title = userError.title;
      toast.message = userError.description;
    } finally {
      setSuggestingTarget(null);
      if (aiQuota) invalidateUserProfileCache(authIdentity);
    }
  }

  const definitionError =
    definitionText.length > FIELD_LIMITS.DEFINITION_MAX ? `Max ${FIELD_LIMITS.DEFINITION_MAX} characters` : undefined;
  const translationError =
    translation.length > FIELD_LIMITS.TRANSLATION_MAX ? `Max ${FIELD_LIMITS.TRANSLATION_MAX} characters` : undefined;
  const commentError =
    comment.length > FIELD_LIMITS.DEFINITION_COMMENT_MAX
      ? `Max ${FIELD_LIMITS.DEFINITION_COMMENT_MAX} characters`
      : undefined;
  const examples = examplesText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const examplesError =
    examples.length > MAX_EXAMPLES_PER_DEFINITION
      ? `Max ${MAX_EXAMPLES_PER_DEFINITION} examples`
      : examples.some((ex) => ex.length > FIELD_LIMITS.EXAMPLE_MAX)
        ? `Each example max ${FIELD_LIMITS.EXAMPLE_MAX} characters`
        : undefined;

  function handleSubmit() {
    if (definitionError || translationError || commentError || examplesError) return;

    const saved: ItemDefinition = {
      id: definition?.id,
      definition: definitionText || undefined,
      translation: translation || undefined,
      comment: comment || undefined,
      examples: examples.length > 0 ? examples : undefined,
    };

    onSave(saved);
    pop();
  }

  return (
    <Form
      navigationTitle={definition ? "Edit Definition" : "Add Definition"}
      isLoading={suggestingTarget !== null}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Definition" onSubmit={handleSubmit} />
          {canSuggestExample && (
            <Action
              title="Suggest Example"
              icon={Icon.Wand}
              shortcut={{ modifiers: ["cmd"], key: "e" }}
              onAction={() => handleSuggest("EXAMPLE")}
            />
          )}
          {canSuggestTranslation && (
            <Action
              title="Suggest Translation"
              icon={Icon.Wand}
              shortcut={{ modifiers: ["cmd"], key: "t" }}
              onAction={() => handleSuggest("TRANSLATION")}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="definition"
        title="Definition"
        placeholder="Enter definition text"
        value={definitionText}
        onChange={setDefinitionText}
        error={definitionError}
        autoFocus
      />

      {(showEmptyTranslation || definition?.translation) && (
        <Form.TextField
          id="translation"
          title="Translation"
          placeholder="Enter translation"
          value={translation}
          onChange={setTranslation}
          error={translationError}
        />
      )}

      <Form.TextArea
        id="comment"
        title="Comment"
        placeholder="Optional comment or note"
        value={comment}
        onChange={setComment}
        error={commentError}
      />

      <Form.TextArea
        id="examples"
        title="Examples"
        placeholder="One example per line"
        value={examplesText}
        onChange={setExamplesText}
        error={examplesError}
      />

      {canSuggestExample && aiQuota && (
        <Form.Description
          title="AI"
          text={
            isAiQuotaSpent(aiQuota)
              ? `${formatAiQuota(aiQuota)} — Get Polidict Plus for unlimited AI`
              : canSuggestTranslation
                ? `${formatAiQuota(aiQuota)} — Press ⌘E to suggest an example, ⌘T a translation`
                : `${formatAiQuota(aiQuota)} — Press ⌘E to suggest an example`
          }
        />
      )}
    </Form>
  );
}
