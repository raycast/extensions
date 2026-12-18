import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useState } from "react";
import { StepForm } from "./components/StepForm";
import { nameError, replaceStep, stepItem } from "./core/forms";
import type { Preset, Step } from "./core/model";
import { encodePreset } from "./core/preset";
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
 * A new macro starts with a short name-and-tags form, which pushes the step editor on submit, so
 * Back/Esc from the editor returns to the details form rather than popping the whole command.
 * Editing an existing macro opens the step editor directly.
 *
 * `onSaved` is how a caller that pushed this view refreshes its list after the write. Its presence
 * also marks the view as pushed: with it the editor pops back after saving; without it the view is
 * the root command, where `pop()` would do nothing, so it confirms with a HUD and closes instead.
 */
export default function Command({ preset, onSaved }: { preset?: Preset; onSaved?: (preset: Preset) => void }) {
  // Editing an existing macro opens the step editor directly.
  if (preset) {
    return <MacroEditor initial={preset} isNew={false} onSaved={onSaved} />;
  }

  // A new macro starts with name and tags, then pushes the step editor so Back returns here.
  return <NewMacroDetails onSaved={onSaved} />;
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
 * The first screen of a new macro: the name-and-tags form, which pushes the step editor on submit.
 * The push (rather than a state swap) is what lets Back/Esc from the editor return here.
 */
function NewMacroDetails({ onSaved }: { onSaved?: (preset: Preset) => void }) {
  const { push, pop } = useNavigation();

  // When this form was itself pushed (a caller passed `onSaved`), saving in the editor must return
  // all the way to that caller, not to this details form. The editor pops its own frame, so we pop
  // this one too before handing the saved macro back to the caller.
  const handleSaved =
    onSaved &&
    ((saved: Preset) => {
      pop();
      onSaved(saved);
    });

  return (
    <MacroDetailsForm
      submitTitle="Continue to Steps"
      onSubmit={(name, tags) =>
        push(
          <MacroEditor
            initial={{ id: crypto.randomUUID(), name, tags, pinned: false, steps: [] }}
            isNew
            onSaved={handleSaved || undefined}
          />,
        )
      }
    />
  );
}

/**
 * The step editor: one selectable row per step, each with its device as a pill, plus a row for the
 * macro's name and tags. New steps go at the end and there is no reordering; any step can
 * be edited in place or deleted. Nothing is written until Save, so going back discards the changes.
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
  const { pop } = useNavigation();
  const { devices, isLoading, loaded } = useStoreData();

  const [name, setName] = useState(initial.name);
  const [tags, setTags] = useState(initial.tags);
  const [steps, setSteps] = useState<Step[]>(initial.steps);

  async function save() {
    const next: Preset = { ...initial, name, tags, steps };
    if (!loaded) {
      // Until the devices are read every step looks like it has a missing device, and encodePreset
      // skips those without checking them, so saving now would bypass validation.
      await showToast({ style: Toast.Style.Failure, title: "Still loading devices, try again in a moment" });
      return;
    }
    try {
      // Validate the whole macro before saving so a step that could never fire (bad value or
      // timing, unsupported transport action, oversized program) can't be stored. Empty
      // destinations validates values/timing/transport-support only, ignoring connectivity.
      encodePreset(next, devices, []);
      await upsertPreset(next);
    } catch (error) {
      await showFailureToast(error, { title: "Could not save macro" });
      return;
    }

    if (onSaved) {
      await showToast({ style: Toast.Style.Success, title: `Saved ${next.name}` });
      onSaved(next);
      pop();
    } else {
      await showHUD(`Saved ${next.name}`, { popToRootType: PopToRootType.Immediate });
    }
  }

  const saveAction = (
    <Action
      title={isNew ? "Create Macro" : "Save Macro"}
      icon={Icon.Check}
      shortcut={Keyboard.Shortcut.Common.Save}
      onAction={save}
    />
  );
  const addStepAction = (
    <Action.Push
      title="Add Step"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<StepForm onSubmit={(step) => setSteps((current) => [...current, step])} />}
    />
  );
  const editDetailsAction = (
    <Action.Push
      title="Edit Name and Tags"
      icon={Icon.Pencil}
      shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
      target={
        <MacroDetailsForm
          name={name}
          tags={tags}
          submitTitle="Done"
          onSubmit={(nextName, nextTags) => {
            setName(nextName);
            setTags(nextTags);
            pop();
          }}
        />
      }
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter steps">
      <List.Section title="Macro">
        <List.Item
          icon={Icon.Music}
          title={name}
          accessories={tags.map((tag) => ({ tag: { value: tag, color: Color.SecondaryText } }))}
          actions={
            <ActionPanel>
              {editDetailsAction}
              {saveAction}
              {addStepAction}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Steps" subtitle={String(steps.length)}>
        {steps.length === 0 ? (
          <List.Item
            icon={Icon.Plus}
            title="Add Step"
            subtitle="No steps yet"
            actions={
              <ActionPanel>
                {addStepAction}
                {saveAction}
                {editDetailsAction}
              </ActionPanel>
            }
          />
        ) : (
          steps.map((step, index) => {
            const item = stepItem(step, devices);
            return (
              <List.Item
                key={index}
                icon={STEP_ICONS[item.kind]}
                title={item.title}
                accessories={
                  item.device
                    ? [
                        {
                          tag: {
                            value: item.device,
                            color: item.device === MISSING_DEVICE ? Color.Red : Color.SecondaryText,
                          },
                        },
                      ]
                    : []
                }
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Edit Step"
                      icon={Icon.Pencil}
                      target={
                        <StepForm
                          step={step}
                          onSubmit={(edited) => setSteps((current) => replaceStep(current, index, edited))}
                        />
                      }
                    />
                    {saveAction}
                    {addStepAction}
                    {editDetailsAction}
                    <Action
                      title="Delete Step"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => setSteps((current) => current.filter((_, i) => i !== index))}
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

/** Name and tags, the macro's only non-step fields: the first screen of a new macro, and its edit form. */
function MacroDetailsForm({
  name: initialName = "",
  tags: initialTags = [],
  submitTitle,
  onSubmit,
}: {
  name?: string;
  tags?: string[];
  submitTitle: string;
  onSubmit: (name: string, tags: string[]) => void;
}) {
  // Every tag used by any macro, so the picker can offer them even on a brand-new macro.
  const { allTags, isLoading } = useStoreData();
  const { handleSubmit, itemProps, values } = useForm<{ name: string; tags: string[]; newTags: string }>({
    onSubmit(form) {
      // Free-text, comma-separated tags the user typed are merged into the selection, because
      // Raycast's TagPicker can only ever select among its rendered children.
      const typed = form.newTags
        .split(",")
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0);
      const merged = [...new Set([...form.tags, ...typed])];
      onSubmit(form.name.trim(), merged);
    },
    initialValues: { name: initialName, tags: initialTags, newTags: "" },
    validation: { name: (value) => nameError(value, "macro") },
  });

  // Choices are every known tag — the union across all macros plus anything already selected (an
  // edited macro may carry a tag no longer used elsewhere) — kept distinct from the selected values.
  const choices = [...new Set([...allTags, ...values.tags])].sort();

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
      <Form.TagPicker {...itemProps.tags} title="Tags">
        {choices.map((tag) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
      </Form.TagPicker>
      <Form.TextField
        {...itemProps.newTags}
        title="New Tags"
        placeholder="chorus, outro"
        info="Comma-separated. Added to the tags above when you submit."
      />
    </Form>
  );
}
