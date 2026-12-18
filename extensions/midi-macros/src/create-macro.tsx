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
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { StepForm } from "./components/StepForm";
import { replaceStep, stepItem } from "./core/forms";
import type { Preset, Step } from "./core/model";
import { loadDevices, upsertPreset } from "./storage";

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
 * A new macro starts with a short name-and-tags form, then this same view swaps to the step editor
 * (state, not a push), so a single `pop()` after saving lands back where the user came from.
 *
 * `onSaved` is how a caller that pushed this view refreshes its list after the write. Its presence
 * also marks the view as pushed: with it the editor pops back after saving; without it the view is
 * the root command, where `pop()` would do nothing, so it confirms with a HUD and closes instead.
 */
export default function Command({ preset, onSaved }: { preset?: Preset; onSaved?: (preset: Preset) => void }) {
  const [draft, setDraft] = useState<Preset | undefined>(preset);

  if (!draft) {
    return (
      <MacroDetailsForm
        submitTitle="Continue to Steps"
        onSubmit={(name, tags) => setDraft({ id: crypto.randomUUID(), name, tags, pinned: false, steps: [] })}
      />
    );
  }
  return <MacroEditor initial={draft} isNew={!preset} onSaved={onSaved} />;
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
  const { data: devices = [], isLoading } = useCachedPromise(loadDevices);

  const [name, setName] = useState(initial.name);
  const [tags, setTags] = useState(initial.tags);
  const [steps, setSteps] = useState<Step[]>(initial.steps);

  async function save() {
    const next: Preset = { ...initial, name, tags, steps };
    try {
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
  const [name, setName] = useState(initialName);
  const [tags, setTags] = useState(initialTags);
  const [nameError, setNameError] = useState<string>();

  function handleSubmit() {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setNameError("Give the macro a name");
      return;
    }
    onSubmit(trimmedName, tags);
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} icon={Icon.ArrowRight} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Verse"
        value={name}
        error={nameError}
        onChange={(value) => {
          setName(value);
          if (nameError) setNameError(undefined);
        }}
      />
      <Form.TagPicker id="tags" title="Tags" value={tags} onChange={setTags}>
        {tags.map((tag) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
