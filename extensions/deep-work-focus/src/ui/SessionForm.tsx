import { Action, ActionPanel, Alert, type Application, confirmAlert, Form, Icon, useNavigation } from "@raycast/api";
import { isDeepStrictEqual } from "node:util";
import { Setup } from "./Setup.tsx";
import { useEffect, useRef, useState } from "react";
import { DURATION_PRESET_MINUTES } from "../lib/defaults.ts";
import type { Category, Config, Mode, Preset, Rules } from "../lib/types.ts";
import { combineEffectiveRules, findMissingCategoryIds, parseSitesText, validateConfig } from "../lib/validate.ts";
import { confirmAllowPlan } from "./raycast.ts";
import { RuleFields } from "./RuleFields.tsx";
import { ArtFields, artFromFields, type ArtFieldsState } from "./ArtFields.tsx";
import { CUSTOM_THEME_VALUE, themeChoiceFor } from "../lib/art-themes.ts";
import { PromptCategoryForm } from "./PromptCategoryForm.tsx";
import type { Art } from "../lib/types.ts";

function categoryRules(ids: string[], categories: Category[]): Rules {
  const apps = new Set<string>();
  const sites = new Set<string>();
  for (const id of ids) {
    const cat = categories.find((c) => c.id === id);
    if (!cat) continue;
    for (const a of cat.apps) apps.add(a);
    for (const w of cat.sites) sites.add(w);
  }
  return { apps: [...apps], sites: [...sites] };
}

function union(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])];
}

function splitSites(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

const CUSTOM_PRESET_VALUE = "__custom__";
const DURATION_CUSTOM_VALUE = "custom";
const DURATION_NONE_VALUE = "none";

function initialDurationChoice(durationMin: number | null): { choice: string; customText: string } {
  if (durationMin === null) {
    return { choice: DURATION_NONE_VALUE, customText: "25" };
  }
  if ((DURATION_PRESET_MINUTES as readonly number[]).includes(durationMin)) {
    return { choice: String(durationMin), customText: String(durationMin) };
  }
  return { choice: DURATION_CUSTOM_VALUE, customText: String(durationMin) };
}

export type SessionFormSubmitPayload = {
  config: Config;
  effective: Rules;
  art: Art;
};

export type SessionFormProps = {
  mode: "start" | "edit";
  initialConfig: Config;
  categories: Category[];
  presets: Preset[];
  applications: Application[];
  showSetup?: boolean;
  isLoading?: boolean;
  submitTitle: string;
  onSubmit: (payload: SessionFormSubmitPayload) => Promise<void>;
  initialArt: Art;
  catalogRev: number;
  onCategoriesChanged?: () => void;
  onCancelSession?: () => Promise<void>;
  onCompleteSession?: () => Promise<void>;
  onRecoverSession?: () => Promise<void>;
  recoveryWarning?: string | null;
};

export function SessionForm({
  mode,
  initialConfig,
  categories,
  presets,
  applications,
  showSetup = false,
  isLoading = false,
  submitTitle,
  onSubmit,
  initialArt,
  catalogRev,
  onCategoriesChanged,
  onCancelSession,
  onCompleteSession,
  onRecoverSession,
  recoveryWarning,
}: SessionFormProps) {
  const initDur = initialDurationChoice(initialConfig.durationMin);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(CUSTOM_PRESET_VALUE);
  const [goal, setGoal] = useState<string>(initialConfig.goal);
  const [durationChoice, setDurationChoice] = useState<string>(initDur.choice);
  const [customDuration, setCustomDuration] = useState<string>(initDur.customText);
  const [ruleMode, setRuleMode] = useState<Mode>(initialConfig.mode);
  const initialCat = categoryRules(initialConfig.categoryIds, categories);
  const [apps, setApps] = useState<string[]>(union(initialConfig.apps, initialCat.apps));
  const [sitesText, setSitesText] = useState<string>(union(initialConfig.sites, initialCat.sites).join("\n"));
  const [categoryIds, setCategoryIds] = useState<string[]>([...initialConfig.categoryIds]);
  const [curtain, setCurtain] = useState<boolean>(initialConfig.curtain);
  const [categoriesState, setCategoriesState] = useState<Category[]>(categories);
  const initThemeChoice = themeChoiceFor(initialArt.theme ?? "");
  const [artFields, setArtFields] = useState<ArtFieldsState>({
    themeChoice: initThemeChoice,
    customTheme: initThemeChoice === CUSTOM_THEME_VALUE ? (initialArt.theme ?? "") : "",
    interval: String(initialArt.intervalSec),
  });

  // Applications / Websites show the merged rules: the session's own entries plus everything
  // contributed by the selected focus categories, so picking a category visibly loads its apps and URLs.

  const [goalError, setGoalError] = useState<string | undefined>();
  const [durationError, setDurationError] = useState<string | undefined>();
  const [sitesError, setSitesError] = useState<string | undefined>();
  const [categoriesError, setCategoriesError] = useState<string | undefined>();

  const detachPreset = () => {
    if (selectedPresetId !== CUSTOM_PRESET_VALUE) {
      setSelectedPresetId(CUSTOM_PRESET_VALUE);
    }
  };

  const handlePresetChange = (value: string) => {
    setSelectedPresetId(value);
    if (value === CUSTOM_PRESET_VALUE) return;
    const preset = presets.find((p) => p.id === value);
    if (!preset) return;

    applyPreset(preset);
  };

  const applyPreset = (preset: Preset) => {
    const dur = initialDurationChoice(preset.config.durationMin);
    setGoal(preset.config.goal);
    setDurationChoice(dur.choice);
    setCustomDuration(dur.customText);
    setRuleMode(preset.config.mode);
    const pc = categoryRules(preset.config.categoryIds, categoriesState);
    setApps(union(preset.config.apps, pc.apps));
    setSitesText(union(preset.config.sites, pc.sites).join("\n"));
    setCategoryIds([...preset.config.categoryIds]);
    setCurtain(preset.config.curtain);
    const presetArt = preset.art ?? initialArt;
    const choice = themeChoiceFor(presetArt.theme ?? "");
    setArtFields({
      themeChoice: choice,
      customTheme: choice === CUSTOM_THEME_VALUE ? (presetArt.theme ?? "") : "",
      interval: String(presetArt.intervalSec),
    });

    setGoalError(undefined);
    setDurationError(undefined);
    setSitesError(undefined);
    setCategoriesError(undefined);
  };

  const handleSubmit = async () => {
    setGoalError(undefined);
    setDurationError(undefined);
    setSitesError(undefined);
    setCategoriesError(undefined);

    const trimmedGoal = goal.trim() || "Focus";
    if (trimmedGoal.length > 160) {
      setGoalError("Goal must be 160 characters or fewer.");
      return;
    }

    let durationMin: number | null = null;
    if (durationChoice === DURATION_NONE_VALUE) {
      durationMin = null;
    } else if (durationChoice === DURATION_CUSTOM_VALUE) {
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

    const missingCats = findMissingCategoryIds(categoryIds, categories);
    if (missingCats.length > 0) {
      setCategoriesError(`Remove unavailable focus categories: ${missingCats.join(", ")}`);
      return;
    }

    let config: Config;
    try {
      config = validateConfig({
        goal: trimmedGoal,
        durationMin,
        mode: ruleMode,
        apps,
        sites: parsedSites.sites,
        categoryIds,
        curtain,
      });
    } catch (err) {
      setGoalError((err as Error).message);
      return;
    }

    const effective = combineEffectiveRules(config, categories);

    if (!(await confirmAllowPlan({ config, effective }, submitTitle))) return;

    await onSubmit({
      config,
      effective,
      art: artFromFields(artFields, { ...initialArt, theme: initialArt.theme ?? "" }),
    });
  };

  const handleCancelClick = async () => {
    if (!onCancelSession) return;
    const confirmed = await confirmAlert({
      title: "Cancel Focus Session?",
      message: "This ends the active session as canceled and triggers onCancel hooks.",
      primaryAction: {
        title: "Cancel Session",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (confirmed) {
      await onCancelSession();
    }
  };

  const handleCategoriesChange = (next: string[]) => {
    detachPreset();
    setCategoriesError(undefined);
    const before = categoryRules(categoryIds, categoriesState);
    const after = categoryRules(next, categoriesState);
    const currentSites = splitSites(sitesText);
    const removedApps = new Set(before.apps.filter((a) => !after.apps.includes(a)));
    const removedSites = new Set(before.sites.filter((w) => !after.sites.includes(w)));
    setApps(
      union(
        apps.filter((a) => !removedApps.has(a)),
        after.apps,
      ),
    );
    setSitesText(
      union(
        currentSites.filter((w) => !removedSites.has(w)),
        after.sites,
      ).join("\n"),
    );
    setCategoryIds(next);
  };

  const { push } = useNavigation();
  const openSetup = () => {
    const choose = (seed: Preset) => {
      // Use the advertised setup even if the saved preset was edited or deleted.
      const saved = presets.find((p) => isDeepStrictEqual(p, seed));
      setSelectedPresetId(saved?.id ?? CUSTOM_PRESET_VALUE);
      applyPreset(seed);
    };
    push(<Setup onChoose={mode === "start" ? choose : undefined} />);
  };

  const didShowSetup = useRef(false);
  useEffect(() => {
    if (showSetup && !didShowSetup.current) {
      didShowSetup.current = true;
      openSetup();
    }
  }, [showSetup, openSetup]);

  const openPromptCategory = () => {
    push(
      <PromptCategoryForm
        applications={applications}
        catalogRev={catalogRev}
        onSaved={(created) => {
          if (!created) return;
          setCategoriesState((prev) => [...prev.filter((c) => c.id !== created.id), created]);
          setCategoryIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
          setApps((prev) => union(prev, created.apps));
          setSitesText((prev) => union(splitSites(prev), created.sites).join("\n"));
          onCategoriesChanged?.();
        }}
      />,
    );
  };

  const categoryIdsSet = new Set(categoriesState.map((c) => c.id));
  const unavailableCategories = categoryIds.filter((id) => !categoryIdsSet.has(id));

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={submitTitle} icon={Icon.Play} onSubmit={handleSubmit} />
          <Action
            title="Create Category from Prompt"
            icon={Icon.Stars}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            onAction={openPromptCategory}
          />
          {mode === "edit" && onCompleteSession && (
            <Action
              title="Complete Session"
              icon={Icon.CheckCircle}
              shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
              onAction={onCompleteSession}
            />
          )}
          {mode === "edit" && onCancelSession && (
            <Action
              title="Cancel Session"
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
              onAction={handleCancelClick}
            />
          )}
          {mode === "edit" && onRecoverSession && recoveryWarning && (
            <Action title="Recover Daemon" icon={Icon.ArrowClockwise} onAction={onRecoverSession} />
          )}
          <Action title={mode === "start" ? "Run Setup" : "Check Permissions"} icon={Icon.Gear} onAction={openSetup} />
        </ActionPanel>
      }
    >
      {recoveryWarning && <Form.Description title="Daemon Status" text={recoveryWarning} />}
      <Form.Dropdown id="preset" title="Preset" value={selectedPresetId} onChange={handlePresetChange}>
        <Form.Dropdown.Item value={CUSTOM_PRESET_VALUE} title="Custom" />
        {presets.map((preset) => (
          <Form.Dropdown.Item key={preset.id} value={preset.id} title={preset.name} />
        ))}
      </Form.Dropdown>

      <Form.TextField
        id="goal"
        title="Goal"
        placeholder="Focus"
        value={goal}
        error={goalError}
        onChange={(v) => {
          detachPreset();
          setGoal(v);
          setGoalError(undefined);
        }}
      />

      <Form.Dropdown
        id="duration"
        title="Duration"
        value={durationChoice}
        onChange={(v) => {
          detachPreset();
          setDurationChoice(v);
          setDurationError(undefined);
        }}
      >
        {DURATION_PRESET_MINUTES.map((mins) => (
          <Form.Dropdown.Item key={mins} value={String(mins)} title={`${mins} Minutes`} />
        ))}
        <Form.Dropdown.Item value={DURATION_CUSTOM_VALUE} title="Custom Minutes" />
        <Form.Dropdown.Item value={DURATION_NONE_VALUE} title="No Limit" />
      </Form.Dropdown>

      {durationChoice === DURATION_CUSTOM_VALUE && (
        <Form.TextField
          id="customDuration"
          title="Custom Minutes"
          placeholder="25"
          value={customDuration}
          error={durationError}
          info="Whole minutes from 1 to 1440."
          onChange={(v) => {
            detachPreset();
            setCustomDuration(v);
            setDurationError(undefined);
          }}
        />
      )}

      <Form.Dropdown
        id="mode"
        title="Mode"
        value={ruleMode}
        onChange={(v) => {
          detachPreset();
          setRuleMode(v as Mode);
        }}
      >
        <Form.Dropdown.Item value="block" title="Block Selected Apps & Websites" />
        <Form.Dropdown.Item value="allow" title="Allow Only Selected Apps & Websites" />
      </Form.Dropdown>

      <Form.TagPicker
        id="categoryIds"
        title="Focus Categories"
        info="Selecting a category fills its apps and websites below."
        value={categoryIds}
        error={categoriesError}
        onChange={handleCategoriesChange}
      >
        {unavailableCategories.map((id) => (
          <Form.TagPicker.Item key={id} value={id} title={id + " (Unavailable)"} />
        ))}
        {categoriesState.map((cat) => (
          <Form.TagPicker.Item key={cat.id} value={cat.id} title={cat.name} />
        ))}
      </Form.TagPicker>

      <RuleFields
        applications={applications}
        apps={apps}
        onAppsChange={(v) => {
          detachPreset();
          setApps(v);
        }}
        sitesText={sitesText}
        onSitesTextChange={(v) => {
          detachPreset();
          setSitesText(v);
          setSitesError(undefined);
        }}
        sitesError={sitesError}
      />

      <Form.Checkbox
        id="curtain"
        title="Art Curtain"
        label="Cover all displays with artwork during this session (hold Escape 3s to hide the curtain; the session keeps running)"
        value={curtain}
        onChange={(v) => {
          detachPreset();
          setCurtain(v);
        }}
      />
      {curtain && <ArtFields state={artFields} onChange={setArtFields} />}
    </Form>
  );
}
