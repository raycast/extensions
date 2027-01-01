import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { Effect, Result } from "effect";
import { useMemo, useState } from "react";
import { parseTags } from "teak-sdk";
import type { RaycastCard, UpdateCardInput } from "../lib/api";
import {
  getRecoveryHint,
  getUserFacingErrorMessage,
  runTeak,
  updateCard,
} from "../lib/api";
import { hiddenAfterTaggingMessage, newlyHiddenTag } from "../lib/hiddenTags";
import {
  explainPaletteEdit,
  MAX_PALETTE_COLORS,
  paletteHexes,
  parsePaletteHexList,
} from "../lib/paletteColors";
import { usePushedView } from "../lib/usePushedView";

interface EditCardFormProps {
  card: RaycastCard;
  onCardUpdated: (next: RaycastCard) => void;
}

interface EditCardFormValues {
  addColors?: string;
  aiTags: string[];
  colors?: string[];
  content?: string;
  notes: string;
  tags: string;
}

const EDITABLE_CONTENT_TYPES = new Set(["text", "quote"]);

export function EditCardForm({ card, onCardUpdated }: EditCardFormProps) {
  const { openedIn, pop } = usePushedView();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [colorsError, setColorsError] = useState<string | undefined>();

  const canEditContent = EDITABLE_CONTENT_TYPES.has(card.type);
  const isPalette = card.type === "palette" && !card.isDeleted;
  const currentHexes = useMemo(() => paletteHexes(card.colors), [card.colors]);
  const initialValues = useMemo<EditCardFormValues>(
    () => ({
      aiTags: card.aiTags,
      content: card.content,
      notes: card.notes ?? "",
      tags: card.tags.join(", "),
    }),
    [card.aiTags, card.content, card.notes, card.tags],
  );

  const handleSubmit = (values: EditCardFormValues) =>
    runTeak(
      Effect.gen(function* () {
        if (isSubmitting) {
          return;
        }

        const added = parsePaletteHexList(values.addColors);
        const removeColors = isPalette
          ? currentHexes.filter((hex) => !(values.colors ?? []).includes(hex))
          : [];
        const addColors = added.hexes.filter(
          (hex) => !currentHexes.includes(hex) || removeColors.includes(hex),
        );
        if (isPalette) {
          const problem = explainPaletteEdit(currentHexes, {
            add: addColors,
            invalid: added.invalid,
            remove: removeColors,
          });
          setColorsError(problem ?? undefined);
          if (problem) {
            return;
          }
        }

        // Only what changed here is sent: the card may have new tags or a new
        // note from somewhere else since this form opened.
        const removeAiTags = card.aiTags.filter(
          (tag) => !values.aiTags.includes(tag),
        );
        const notes = values.notes.trim();
        const tags = parseTags(values.tags) ?? [];
        const changes: UpdateCardInput = {
          ...(canEditContent && values.content !== card.content
            ? { content: values.content }
            : {}),
          ...(notes === initialValues.notes.trim()
            ? {}
            : { notes: notes || null }),
          ...(tags.join() === (parseTags(initialValues.tags) ?? []).join()
            ? {}
            : { tags }),
          ...(removeAiTags.length > 0 ? { removeAiTags } : {}),
          ...(removeColors.length > 0 ? { removeColors } : {}),
          ...(addColors.length > 0 ? { addColors } : {}),
        };
        if (Object.keys(changes).length === 0) {
          pop();
          return;
        }

        setIsSubmitting(true);
        yield* Effect.gen(function* () {
          const toast = yield* Effect.promise(() =>
            showToast({
              style: Toast.Style.Animated,
              title: "Saving card changes...",
            }),
          );

          const outcome = yield* Effect.result(updateCard(card.id, changes));
          if (Result.isSuccess(outcome)) {
            const updated = outcome.success;
            onCardUpdated(updated);
            toast.style = Toast.Style.Success;
            toast.title = "Card updated";
            const hiddenTag = newlyHiddenTag(card.tags, updated.tags);
            if (hiddenTag) {
              toast.message = hiddenAfterTaggingMessage(hiddenTag);
            }
            pop();
          } else {
            const error = outcome.failure;
            toast.style = Toast.Style.Failure;
            toast.title = "Update failed";
            const hint = getRecoveryHint(error);
            toast.message = hint
              ? `${getUserFacingErrorMessage(error)} ${hint}`
              : getUserFacingErrorMessage(error);
          }
        }).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              setIsSubmitting(false);
            }),
          ),
        );
      }),
      "interactive",
      openedIn,
    );

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Checkmark}
            onSubmit={handleSubmit}
            title={isSubmitting ? "Saving..." : "Save Changes"}
          />
        </ActionPanel>
      }
      navigationTitle="Edit Card"
    >
      {canEditContent ? (
        <Form.TextArea
          defaultValue={initialValues.content}
          enableMarkdown={card.type === "text"}
          id="content"
          title={card.type === "quote" ? "Quote" : "Content"}
        />
      ) : null}
      {isPalette ? (
        <Form.TagPicker
          defaultValue={currentHexes}
          id="colors"
          info="Remove a color to take it out of the palette."
          title="Colors"
        >
          {currentHexes.map((hex) => (
            <Form.TagPicker.Item
              icon={{ source: Icon.CircleFilled, tintColor: hex }}
              key={hex}
              title={hex}
              value={hex}
            />
          ))}
        </Form.TagPicker>
      ) : null}
      {isPalette ? (
        <Form.TextField
          error={colorsError}
          id="addColors"
          info={`Hex codes, separated by commas. A palette holds up to ${MAX_PALETTE_COLORS} colors.`}
          onChange={() => setColorsError(undefined)}
          placeholder="#FF5500, 2A9D8F"
          title="Add Colors"
        />
      ) : null}
      <Form.TextArea
        defaultValue={initialValues.notes}
        id="notes"
        placeholder="Add notes for this card..."
        title="Notes"
      />
      <Form.TextField
        defaultValue={initialValues.tags}
        id="tags"
        placeholder="design, research, inspiration"
        title="Tags"
      />
      {card.aiTags.length > 0 ? (
        <Form.TagPicker
          defaultValue={initialValues.aiTags}
          id="aiTags"
          info="Tags Teak added. Remove any that don't fit."
          title="Teak Tags"
        >
          {card.aiTags.map((tag) => (
            <Form.TagPicker.Item key={tag} title={tag} value={tag} />
          ))}
        </Form.TagPicker>
      ) : null}
    </Form>
  );
}
