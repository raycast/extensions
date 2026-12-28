import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { StepForm } from "./components/StepForm";
import {
  mergeTags,
  nameError,
  nameFieldValue,
  replaceStep,
  saveStatus,
  stepItem,
  tagChoices,
  UNTITLED_MACRO,
} from "./core/forms";
import type { Preset, Step } from "./core/model";
import { macroLengthError, stepError } from "./core/preset";
import { loadStore, upsertPreset } from "./storage";

const STEP_ICONS: Record<Step["type"], Icon> = {
  message: Icon.Music,
  transport: Icon.Play,
  raw: Icon.Code,
  wait: Icon.Clock,
};

const MISSING_DEVICE = "Missing device";

/**
 * Create Macro, also reused to edit: `preset` is undefined when creating and the
 * existing macro when editing, so Search Macros' edit action can push this same view.
 *
 * Both open the step editor directly, and the editor saves every change as it is made, so Back/Esc
 * leaves the macro in one step without losing anything. A new macro starts as "Untitled Macro" and
 * is first written on its first change, so opening Create Macro and leaving at once saves nothing.
 *
 * `onSaved` is how a caller that pushed this view refreshes its list after each write.
 */
export default function Command({ preset, onSaved }: { preset?: Preset; onSaved?: (preset: Preset) => void }) {
  // Held in state so the new macro's id is made once, not on every render.
  const [initial] = useState<Preset>(
    () => preset ?? { id: crypto.randomUUID(), name: UNTITLED_MACRO, tags: [], pinned: false, steps: [] },
  );
  return <MacroEditor initial={initial} isNew={!preset} onSaved={onSaved} />;
}

/**
 * The saved devices and every tag used by any macro, read from the shared `loadStore` cache.
 *
 * Each view that needs them calls this itself rather than taking them as props: a pushed view keeps
 * the props it was pushed with, so a list handed down while the caller was still loading would stay
 * empty (and its spinner would never stop). `loaded` is false until the first read lands.
 */
function useStoreData() {
  const { data, isLoading } = useCachedPromise(loadStore);
  return {
    devices: data?.devices ?? [],
    allTags: [...new Set((data?.presets ?? []).flatMap((p) => p.tags))].sort(),
    isLoading,
    loaded: data !== undefined,
  };
}

/**
 * The step editor: one selectable row per step, each with its device as a pill, plus a row for the
 * macro's name and tags. New steps go at the end and there is no reordering; any step can
 * be edited in place or deleted. Every change is saved at once, after checking any step it adds or
 * edits; there is no Save. A step that can no longer be sent is flagged so it can be fixed or deleted.
 */
function MacroEditor({
  initial,
  isNew,
  onSaved,
}: {
  initial: Preset;
  isNew: boolean;
  onSaved?: (preset: Preset) => void;
}) {
  const { devices, isLoading, loaded } = useStoreData();

  const [macro, setMacro] = useState<Preset>(initial);
  // An existing macro is already stored; a new one is written on its first change.
  const [saved, setSaved] = useState(!isNew);
  // The latest macro, for changes made from views pushed before the last render, and the chain of
  // writes: each read-modify-writes the whole store, so they run one at a time, in order.
  const latest = useRef(initial);
  const writes = useRef<Promise<unknown>>(Promise.resolve());

  /**
   * Applies a change to the macro and saves it. Resolves true once the change is stored, or false
   * (after a failure toast) when it is invalid or the write fails, leaving the macro as it was.
   *
   * The whole change runs inside the writes chain, so `next` is built from the macro as the
   * previous write left it, and the view only shows a change (and "Saved") after it is stored. A
   * pushed form waits for this and stays open on false, so the user's input is never thrown away.
   *
   * `submitted` is the step being added or edited, if any. Only it and the macro's total length are
   * checked, never the other steps, so one already-broken step (say, after its device's transport
   * was changed) doesn't block fixing it or editing the rest. A delete or a rename passes no step
   * and is not validated: removing a step can't make the others invalid.
   */
  async function change(update: (current: Preset) => Preset, submitted?: Step): Promise<boolean> {
    if (submitted !== undefined && !loaded) {
      // Until the devices are read every step looks like it has a missing device, which stepError
      // skips without checking, so saving now would bypass validation.
      await showToast({ style: Toast.Style.Failure, title: "Still loading devices, try again in a moment" });
      return false;
    }
    const write = writes.current.then(async () => {
      const next = update(latest.current);
      try {
        if (submitted !== undefined) {
          // Reject a step that could never fire (bad value or timing, unsupported transport action,
          // oversized program), using the same encoders as a send.
          const error = stepError(submitted, devices) ?? macroLengthError(next, devices);
          if (error !== undefined) {
            throw new Error(error);
          }
        }
        await upsertPreset(next);
      } catch (error) {
        await showFailureToast(error, { title: "Could not save macro" });
        return false;
      }
      latest.current = next;
      setMacro(next);
      setSaved(true);
      onSaved?.(next);
      return true;
    });
    writes.current = write;
    return write;
  }

  async function deleteStep(index: number) {
    const confirmed = await confirmAlert({
      title: "Delete Step?",
      message: "Changes save as you make them, so this cannot be undone.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (confirmed) {
      await change((current) => ({ ...current, steps: current.steps.filter((_, i) => i !== index) }));
    }
  }

  const addStepAction = (
    <Action.Push
      title="Add Step"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <StepForm onSubmit={(step) => change((current) => ({ ...current, steps: [...current.steps, step] }), step)} />
      }
    />
  );
  const editDetailsAction = (
    <Action.Push
      title="Edit Name and Tags"
      icon={Icon.Pencil}
      shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
      target={
        <MacroDetailsForm
          name={nameFieldValue(macro.name)}
          tags={macro.tags}
          submitTitle="Save"
          onSubmit={(name, tags) => change((current) => ({ ...current, name, tags }))}
        />
      }
    />
  );

  return (
    // No navigationTitle: as a root command Raycast already shows the command's title, and the
    // save status lives in the Macro section's subtitle instead.
    <List isLoading={isLoading} searchBarPlaceholder="Filter steps">
      <List.Section title="Macro" subtitle={saveStatus(saved)}>
        <List.Item
          icon={Icon.Music}
          title={macro.name}
          accessories={macro.tags.map((tag) => ({ tag: { value: tag, color: Color.SecondaryText } }))}
          actions={
            <ActionPanel>
              {editDetailsAction}
              {addStepAction}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Steps" subtitle={String(macro.steps.length)}>
        {macro.steps.length === 0 ? (
          <List.Item
            icon={Icon.Plus}
            title="Add Step"
            subtitle="No steps yet"
            actions={
              <ActionPanel>
                {addStepAction}
                {editDetailsAction}
              </ActionPanel>
            }
          />
        ) : (
          macro.steps.map((step, index) => {
            const item = stepItem(step, devices);
            // A step saved before its device changed (or imported) may no longer be sendable. It is
            // flagged here, with the reason as the tooltip, so the user can edit or delete it.
            const error = stepError(step, devices);
            const accessories: List.Item.Accessory[] = [];
            if (error !== undefined) {
              accessories.push({ tag: { value: "Invalid", color: Color.Red }, tooltip: error });
            }
            if (item.device) {
              accessories.push({
                tag: { value: item.device, color: item.device === MISSING_DEVICE ? Color.Red : Color.SecondaryText },
              });
            }
            return (
              <List.Item
                key={index}
                icon={STEP_ICONS[item.kind]}
                title={item.title}
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Edit Step"
                      icon={Icon.Pencil}
                      target={
                        <StepForm
                          step={step}
                          onSubmit={(edited) =>
                            change(
                              (current) => ({ ...current, steps: replaceStep(current.steps, index, edited) }),
                              edited,
                            )
                          }
                        />
                      }
                    />
                    {addStepAction}
                    {editDetailsAction}
                    <Action
                      title="Delete Step"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => deleteStep(index)}
                    />
                  </ActionPanel>
                }
              />
            );
          })
        )}
      </List.Section>
    </List>
  );
}

/**
 * Name and tags, the macro's only non-step fields: edited from the step editor, and asked for when
 * an unnamed macro is saved. `onSubmit` saves them; the form closes only once it reports success,
 * so a failed save leaves the user's input in place.
 */
function MacroDetailsForm({
  name: initialName = "",
  tags: initialTags = [],
  submitTitle,
  onSubmit,
}: {
  name?: string;
  tags?: string[];
  submitTitle: string;
  onSubmit: (name: string, tags: string[]) => Promise<boolean> | boolean;
}) {
  const { pop } = useNavigation();
  // Every tag used by any macro, so the picker can offer them even on a brand-new macro.
  const { allTags, isLoading } = useStoreData();
  const { handleSubmit, itemProps, values } = useForm<{ name: string; tags: string[]; newTags: string }>({
    async onSubmit(form) {
      if (await onSubmit(form.name.trim(), mergeTags(form.tags, form.newTags))) {
        pop();
      }
    },
    initialValues: { name: initialName, tags: initialTags, newTags: "" },
    validation: { name: (value) => nameError(value, "macro") },
  });

  // With no tags anywhere yet the picker would be an empty box with nothing to pick, so it is
  // hidden and new tags are typed in the text field alone.
  const choices = tagChoices(allTags, values.tags);
  const hasChoices = choices.length > 0;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.name} title="Name" placeholder="Verse" />
      {hasChoices && (
        <Form.TagPicker {...itemProps.tags} title="Tags">
          {choices.map((tag) => (
            <Form.TagPicker.Item key={tag} value={tag} title={tag} />
          ))}
        </Form.TagPicker>
      )}
      <Form.TextField
        {...itemProps.newTags}
        title={hasChoices ? "New Tags" : "Tags"}
        placeholder="chorus, outro"
        info={hasChoices ? "Comma-separated. Added to the tags above when you submit." : "Comma-separated."}
      />
    </Form>
  );
}
