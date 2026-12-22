import { ruleDraft, editedRules, changeCategories } from "./lib/rule-editor.ts";
import {
  Action,
  ActionPanel,
  Alert,
  type Application,
  Color,
  confirmAlert,
  environment,
  Form,
  getApplications,
  Icon,
  List,
  popToRoot,
  showHUD,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { deletePreset, loadCatalog, savePreset } from "./lib/catalog.ts";
import { artFromPreferences, defaultConfig, DURATION_PRESET_MINUTES } from "./lib/defaults.ts";
import { formatFailureMessage, inspectSession, startSession } from "./lib/ipc.ts";
import type { Category, Config, Mode, Plan, Preset } from "./lib/types.ts";
import { combineEffectiveRules, findMissingCategoryIds, parseSitesText, validateConfig } from "./lib/validate.ts";
import {
  confirmAllowPlan,
  drainLocalEventsSilently,
  getExtensionPrefs,
  refreshMenuBar,
  runForeground,
  showErrorToast,
} from "./ui/raycast.ts";
import { RuleFields } from "./ui/RuleFields.tsx";
import { ArtFields, artFromFields, type ArtFieldsState } from "./ui/ArtFields.tsx";
import { CUSTOM_THEME_VALUE, PREFS_THEME_VALUE, themeChoiceFor } from "./lib/art-themes.ts";
import type { Art } from "./lib/types.ts";

const DURATION_CUSTOM = "custom";
const DURATION_NONE = "none";

function durationToChoice(durationMin: number | null): { choice: string; customText: string } {
  if (durationMin === null) return { choice: DURATION_NONE, customText: "25" };
  if ((DURATION_PRESET_MINUTES as readonly number[]).includes(durationMin)) {
    return { choice: String(durationMin), customText: String(durationMin) };
  }
  return { choice: DURATION_CUSTOM, customText: String(durationMin) };
}

function PresetFormView({
  initial,
  categories,
  applications,
  catalogRev,
  onSaved,
}: {
  initial?: Preset;
  categories: Category[];
  applications: Application[];
  catalogRev: number;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const baseCfg = initial?.config ?? defaultConfig();
  const initDur = durationToChoice(baseCfg.durationMin);

  const [name, setName] = useState(initial?.name ?? "");
  const [goal, setGoal] = useState(baseCfg.goal);
  const [durationChoice, setDurationChoice] = useState(initDur.choice);
  const [customDuration, setCustomDuration] = useState(initDur.customText);
  const [mode, setMode] = useState<Mode>(baseCfg.mode);
  const [draft, setDraft] = useState(() => ruleDraft(baseCfg, categories));
  const {
    apps,
    sitesText,
    config: { categoryIds },
  } = draft;
  const [curtain, setCurtain] = useState<boolean>(baseCfg.curtain);
  const initArtChoice = initial?.art ? themeChoiceFor(initial.art.theme ?? "") : PREFS_THEME_VALUE;
  const [artFields, setArtFields] = useState<ArtFieldsState>({
    themeChoice: initArtChoice,
    customTheme: initial?.art && initArtChoice === CUSTOM_THEME_VALUE ? (initial.art.theme ?? "") : "",
    interval: String(initial?.art?.intervalSec ?? artFromPreferences(getExtensionPrefs()).intervalSec),
  });

  const [nameError, setNameError] = useState<string | undefined>();
  const [goalError, setGoalError] = useState<string | undefined>();
  const [durationError, setDurationError] = useState<string | undefined>();
  const [sitesError, setSitesError] = useState<string | undefined>();

  const handleSubmit = async () => {
    setNameError(undefined);
    setGoalError(undefined);
    setDurationError(undefined);
    setSitesError(undefined);

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 120) {
      setNameError("Enter a preset name (1-120 characters).");
      return;
    }

    const trimmedGoal = goal.trim() || "Focus";
    if (trimmedGoal.length > 160) {
      setGoalError("Goal must be 160 characters or fewer.");
      return;
    }

    let durationMin: number | null = null;
    if (durationChoice === DURATION_NONE) {
      durationMin = null;
    } else if (durationChoice === DURATION_CUSTOM) {
      if (!/^\d+$/.test(customDuration.trim())) {
        setDurationError("Enter a whole number between 1 and 1440.");
        return;
      }
      const parsed = Number.parseInt(customDuration.trim(), 10);
      if (parsed < 1 || parsed > 1440) {
        setDurationError("Duration must be between 1 and 1440 minutes.");
        return;
      }
      durationMin = parsed;
    } else {
      durationMin = Number.parseInt(durationChoice, 10);
    }

    const parsedSites = parseSitesText(sitesText);
    if (parsedSites.invalid.length > 0) {
      setSitesError(`Invalid website pattern: ${parsedSites.invalid[0]}`);
      return;
    }

    let config: Config;
    try {
      config = validateConfig({
        ...editedRules(draft, categories),
        goal: trimmedGoal,
        durationMin,
        mode,
        curtain,
      });
    } catch (err) {
      setGoalError((err as Error).message);
      return;
    }

    const effective = combineEffectiveRules(config, categories);
    if (!(await confirmAllowPlan({ config, effective }, "Save Preset"))) return;

    try {
      const art: Art | undefined =
        artFields.themeChoice === PREFS_THEME_VALUE
          ? undefined
          : artFromFields(artFields, { ...artFromPreferences(getExtensionPrefs()) });
      await savePreset(
        environment.supportPath,
        { id: initial?.id, name: trimmedName, config, ...(art ? { art } : {}) },
        catalogRev,
      );
      await showToast({
        style: Toast.Style.Success,
        title: initial ? "Preset Updated" : "Preset Created",
        message: trimmedName,
      });
      onSaved();
      pop();
    } catch (err) {
      await showErrorToast("Could Not Save Preset", (err as Error).message);
    }
  };

  return (
    <Form
      navigationTitle={initial ? `Edit Preset: ${initial.name}` : "Create Focus Preset"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={initial ? "Save Preset" : "Create Preset"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Preset Name"
        placeholder="Deep Work — 90m"
        value={name}
        error={nameError}
        onChange={(v) => {
          setName(v);
          setNameError(undefined);
        }}
      />
      <Form.TextField
        id="goal"
        title="Goal"
        placeholder="Focus"
        value={goal}
        error={goalError}
        onChange={(v) => {
          setGoal(v);
          setGoalError(undefined);
        }}
      />
      <Form.Dropdown id="duration" title="Duration" value={durationChoice} onChange={setDurationChoice}>
        {DURATION_PRESET_MINUTES.map((mins) => (
          <Form.Dropdown.Item key={mins} value={String(mins)} title={`${mins} Minutes`} />
        ))}
        <Form.Dropdown.Item value={DURATION_CUSTOM} title="Custom Minutes" />
        <Form.Dropdown.Item value={DURATION_NONE} title="No Limit" />
      </Form.Dropdown>
      {durationChoice === DURATION_CUSTOM && (
        <Form.TextField
          id="customDuration"
          title="Custom Minutes"
          value={customDuration}
          error={durationError}
          onChange={(v) => {
            setCustomDuration(v);
            setDurationError(undefined);
          }}
        />
      )}
      <Form.Dropdown id="mode" title="Mode" value={mode} onChange={(v) => setMode(v as Mode)}>
        <Form.Dropdown.Item value="block" title="Block Selected Apps & Websites" />
        <Form.Dropdown.Item value="allow" title="Allow Only Selected Apps & Websites" />
      </Form.Dropdown>
      <Form.TagPicker
        id="categoryIds"
        title="Focus Categories"
        value={categoryIds}
        onChange={(ids) => setDraft(changeCategories(draft, categories, ids))}
      >
        {categories.map((cat) => (
          <Form.TagPicker.Item key={cat.id} value={cat.id} title={cat.name} />
        ))}
      </Form.TagPicker>
      <RuleFields
        applications={applications}
        apps={apps}
        onAppsChange={(apps) => setDraft({ ...draft, apps })}
        sitesText={sitesText}
        onSitesTextChange={(v) => {
          setDraft({ ...draft, sitesText: v });
          setSitesError(undefined);
        }}
        sitesError={sitesError}
      />
      <Form.Checkbox
        id="curtain"
        title="Art Curtain"
        label="Enable Art Curtain for this preset"
        value={curtain}
        onChange={setCurtain}
      />
      {curtain && <ArtFields state={artFields} onChange={setArtFields} allowPreferences />}
    </Form>
  );
}

export default function ManagePresetsCommand() {
  const { push } = useNavigation();
  const { data, isLoading, revalidate } = usePromise(async () => {
    await drainLocalEventsSilently();
    const [catalog, applications] = await Promise.all([loadCatalog(environment.supportPath), getApplications()]);
    const snapshot = inspectSession(environment.supportPath);
    return { catalog, applications, snapshot };
  });

  const catalog = data?.catalog;
  const applications = data?.applications ?? [];
  const active = data?.snapshot.active ?? false;

  const openCreateForm = () => {
    if (!catalog) return;
    push(
      <PresetFormView
        categories={catalog.categories}
        applications={applications}
        catalogRev={catalog.rev}
        onSaved={revalidate}
      />,
    );
  };

  const handleStartPreset = async (preset: Preset) => {
    if (!catalog) return;
    if (active) {
      await showErrorToast("Session Already Active", "Complete or edit the running session first.");
      return;
    }

    const missing = findMissingCategoryIds(preset.config.categoryIds, catalog.categories);
    if (missing.length > 0) {
      await showErrorToast("Preset Needs Update", `Missing categories: ${missing.join(", ")}`);
      return;
    }

    const plan: Plan = {
      config: preset.config,
      effective: combineEffectiveRules(preset.config, catalog.categories),
      art: artFromPreferences(getExtensionPrefs(), preset.art),
    };

    if (!(await confirmAllowPlan(plan, "Start Focus Session"))) return;
    const outcome = await startSession(environment.supportPath, plan);
    if (outcome.status === "acked" && outcome.ack.ok) {
      await drainLocalEventsSilently();
      await refreshMenuBar();
      await showHUD(`Focus started: ${outcome.ack.state.plan.config.goal}`);
      await popToRoot();
      return;
    }

    await showErrorToast(
      "Could Not Start Preset",
      outcome.status === "acked" && !outcome.ack.ok
        ? formatFailureMessage(outcome.ack.error)
        : outcome.status === "spawn_error"
          ? outcome.message
          : "Timed out waiting for daemon confirmation.",
    );
    revalidate();
  };

  const handleDelete = async (preset: Preset) => {
    if (!catalog) return;
    const confirmed = await confirmAlert({
      title: `Delete "${preset.name}"?`,
      message: "This preset will be permanently removed.",
      primaryAction: { title: "Delete Preset", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    try {
      await deletePreset(environment.supportPath, preset.id, catalog.rev);
      await showToast({ style: Toast.Style.Success, title: "Preset Deleted", message: preset.name });
      revalidate();
    } catch (err) {
      await showErrorToast("Could Not Delete Preset", (err as Error).message);
    }
  };

  const presets = catalog?.presets ?? [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search focus presets..."
      actions={
        <ActionPanel>
          <Action title="Create Focus Preset" icon={Icon.Plus} onAction={openCreateForm} />
        </ActionPanel>
      }
    >
      {presets.length === 0 && !isLoading ? (
        <List.EmptyView
          title="No Focus Presets"
          description="Create reusable focus sessions with preset goals, durations, rules, and Art Curtain."
          actions={
            <ActionPanel>
              <Action title="Create Focus Preset" icon={Icon.Plus} onAction={openCreateForm} />
            </ActionPanel>
          }
        />
      ) : (
        presets.map((preset) => {
          const durationLabel = preset.config.durationMin === null ? "No Limit" : `${preset.config.durationMin}m`;
          const tags: List.Item.Accessory[] = [
            { tag: durationLabel },
            {
              tag: {
                value: preset.config.mode === "block" ? "Block" : "Allow",
                color: preset.config.mode === "block" ? Color.Orange : Color.Green,
              },
            },
          ];
          if (preset.config.curtain) {
            tags.push({ tag: { value: "Art Curtain", color: Color.Purple } });
          }

          return (
            <List.Item
              key={preset.id}
              title={preset.name}
              subtitle={preset.config.goal}
              accessories={tags}
              actions={
                <ActionPanel>
                  {!active && (
                    <Action
                      title="Start Preset"
                      icon={Icon.Play}
                      onAction={() => runForeground(() => handleStartPreset(preset))}
                    />
                  )}
                  <Action
                    title="Edit Preset"
                    icon={Icon.Pencil}
                    onAction={() => {
                      if (!catalog) return;
                      push(
                        <PresetFormView
                          initial={preset}
                          categories={catalog.categories}
                          applications={applications}
                          catalogRev={catalog.rev}
                          onSaved={revalidate}
                        />,
                      );
                    }}
                  />
                  <Action
                    title="Create Focus Preset"
                    icon={Icon.Plus}
                    shortcut={Keyboard.Shortcut.Common.New}
                    onAction={openCreateForm}
                  />
                  <Action
                    title="Delete Preset"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => handleDelete(preset)}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
