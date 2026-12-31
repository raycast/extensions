import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { type RunRecord, type RunSettings, settingsOf } from "../lib/background";
import { type Input, isPlainName, isThinking, type RunSpec } from "../lib/argv";
import { classifyFile, classifyText, describeInput, isLong, recheckFile } from "../lib/classify";
import { filledLength } from "../lib/variables";
import { dict } from "../lib/dict";
import { type Resolved, savedLabel, sourceLabel, tabSite } from "../lib/input";
import { isForeground } from "../lib/history";
import { basename, join } from "node:path";
import {
  CONTEXTS_DIR,
  listNames,
  loadContexts,
  loadProfiles,
  loadStrategies,
  loadTranscriptionModels,
  orEmpty,
  readText,
} from "../lib/loaders";
import { groupByVendor, type ModelPair, pairKey, parsePairKey } from "../lib/models";
import { OUTPUT_LABEL, type OutputMode } from "../lib/output";
import {
  modelLabel,
  readWorkflow,
  stepsText,
  unionVariables,
  type Workflow,
  type WorkflowStep,
  workflowVariableValues,
} from "../lib/workflow";
import { errorText, PROFILES_DIR } from "./deliver";
import type { ResultProps } from "./result";
import { startRun } from "./start-run";
import { pickerSeed, prefs, systemPromptFor } from "./storage";
import { useModelRows } from "./use-model-rows";
import { RAYCAST_AI, runModel } from "../lib/models";
import { canUseRaycastAI } from "./raycast-ai";

const AI_KEY = pairKey(RAYCAST_AI);

/** A chain's file as it reads now (it may have changed since it was listed), or a toast saying why it can't run. */
export function recheckChain(path: string, installed?: ReadonlySet<string>): Workflow | undefined {
  const parsed = readWorkflow(path, installed);
  if (parsed.ok) return parsed.workflow;
  void showToast({ style: Toast.Style.Failure, title: "Can't run this chain", message: parsed.reason });
}

/**
 * The same, with each step's pattern checked against what fabric lists now, for views that hold no pattern list.
 * A list that can't be read checks nothing: the run then fails with fabric's own words.
 */
export async function recheckInstalledChain(path: string): Promise<Workflow | undefined> {
  const names = await orEmpty(listNames(prefs().fabricPath, "--listpatterns"));
  return recheckChain(path, names.length ? new Set(names) : undefined);
}

/** Model's value for fabric's own default, where a blank Model would mean Raycast AI. Not a `Vendor|model` key. */
const FABRIC_KEY = "fabric-default";

/** A run whose Result view is open, which Change Options puts back in the form, input included. In memory only. */
export type OpenRun = Pick<ResultProps, "spec" | "inputLabel" | "output" | "target" | "background" | "outputFolder">;

/** The form's text and file for an input: a link or text goes in the box, an image or recording is the file. */
const fieldsFor = (input: Input): { text: string; files: string[] } => ({
  text: "text" in input ? input.text : "url" in input ? input.url : "",
  files: "path" in input ? [input.path] : [],
});

/** A dropdown's names plus the one a past run used, which fabric may not have listed yet or any more. */
const withPast = (names: string[] = [], past?: string) => (past && !names.includes(past) ? [past, ...names] : names);

/** The form's title for each error key; a variable's key is `var:<name>`. */
const FIELD_TITLE = {
  text: "URL or Text",
  file: "Or a File",
  session: "Session",
  thinking: "Thinking Tokens",
  model: "Model",
};
/** Error keys whose field sits under Advanced Options. */
const ADVANCED = new Set(["session", "thinking", "model"]);
const THINKING_LEVELS = ["off", "low", "medium", "high"];
const fieldTitle = (key: string) =>
  key.startsWith("var:") ? key.slice(4) : FIELD_TITLE[key as keyof typeof FIELD_TITLE];

/**
 * Runs a pattern, a chain (`workflow`, validated when the form opened and again at Run) or, with neither, continues a session
 * (fabric then just adds the new input to it). `pinned` is the pattern's pinned model, chosen when
 * the form opens; a chain has none. `past` is the run Run Again starts from: its settings fill the form.
 * `open` is the run Change Options starts from: its settings fill the form and so does its input.
 */
export function ConfigureRun({
  pattern,
  workflow,
  session: initialSession,
  pinned,
  past,
  open,
  resolved,
  onRun,
}: {
  pattern?: string;
  workflow?: { name: string; path: string; steps: WorkflowStep[] };
  session?: string;
  pinned?: ModelPair;
  past?: Pick<RunRecord, "inputLabel" | "settings" | "kind">;
  open?: OpenRun;
  resolved: Resolved;
  onRun: () => void;
}) {
  const p = prefs();
  const mode = workflow ? "workflow" : pattern ? "pattern" : "session";
  const { push } = useNavigation();
  const openInput = open?.spec.input;
  const start = openInput
    ? fieldsFor(openInput)
    : {
        text:
          resolved.source === "selection" || resolved.source === "clipboard" || resolved.source === "tab"
            ? resolved.text
            : "",
        files: resolved.source === "finder" ? resolved.paths.slice(0, 1) : [],
      };
  const startText = start.text;
  const [text, setText] = useState(startText);
  const [files, setFiles] = useState<string[]>(start.files);
  const wasYt = openInput?.kind === "youtube" ? openInput : undefined;
  const [ytMode, setYtMode] = useState(wasYt?.timestamps ? "timestamps" : "transcript");
  const [comments, setComments] = useState(!!wasYt?.comments);
  const [metadata, setMetadata] = useState(!!wasYt?.metadata);
  const wasTranscribe = openInput?.kind === "media" ? openInput.transcribeModel : undefined;
  const [transcribeModel, setTranscribeModel] = useState(wasTranscribe ?? "");
  // A run's variables are keyed as its patterns spell them (`{{ name }}` keeps its spaces); a field is the bare name.
  const [vars, setVars] = useState(() =>
    dict<string>(Object.fromEntries(Object.entries(open?.spec.variables ?? {}).map(([k, v]) => [k.trim(), v]))),
  );
  const [output, setOutput] = useState<OutputMode>(open?.output ?? p.defaultOutput);
  const again = !!past || !!open;
  const was: Partial<RunSettings> = open ? settingsOf(open.spec) : (past?.settings ?? {});
  // Open for a past run, so the settings it brings back (its model above all) are in sight.
  const [advanced, setAdvanced] = useState(!!initialSession || again);
  // Configs are read from disk here, so one deleted or renamed since the run can't be chosen; the form says so.
  const profiles = useMemo(() => loadProfiles(PROFILES_DIR), []);
  const wasConfig = profiles.find((x) => x.path === was.profile?.path);
  const goneConfig = wasConfig ? undefined : was.profile;
  const [profile, setProfile] = useState(wasConfig?.name ?? "");
  const [strategy, setStrategy] = useState(was.strategy ?? "");
  const [context, setContext] = useState(was.context ?? "");
  const [session, setSession] = useState(initialSession ?? "");
  // A `Vendor|model` key: the same model name under two vendors is two choices.
  // A Config's model won over the run's own, so with the Config gone it is the model the run used.
  const wasPair = goneConfig?.model ? goneConfig : was;
  const wasModel = wasPair.model && wasPair.vendor ? { model: wasPair.model, vendor: wasPair.vendor } : undefined;
  const firstModel = again ? wasModel : pinned;
  // ISC-125: Raycast AI answers a pattern's prompt. Never a chain (its preview is only the last step)
  // or a session (fabric keeps the conversation, Raycast AI can't add to it).
  const aiAvailable = useMemo(() => mode === "pattern" && canUseRaycastAI(), []);
  // The run form's "Let fabric choose" stands for the Default Model when that is Raycast AI (ISC-141.3).
  const defaultIsAI = aiAvailable && p.defaultModel === "raycast-ai";
  // A past run that used no model of its own ran on fabric's default. Blank would now send it to Raycast AI, so
  // it is a choice of its own there.
  const keepsFabric = again && defaultIsAI && !wasModel && !wasConfig?.model;
  const [model, setModel] = useState(firstModel ? pairKey(firstModel) : keepsFabric ? FABRIC_KEY : "");
  const onRaycastAI = model === AI_KEY;
  const [vendor, setVendor] = useState("");
  const wasTokens = !!was.thinking && !THINKING_LEVELS.includes(was.thinking);
  const [thinking, setThinking] = useState(wasTokens ? "tokens" : (was.thinking ?? ""));
  const [thinkingTokens, setThinkingTokens] = useState(wasTokens ? (was.thinking ?? "") : "");
  const [search, setSearch] = useState(!!was.search);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  /** What a Model change clears: every refusal tied to the model (ISC-138.1). */
  const clearModelErrors = () => setErrors((e) => ({ ...e, model: undefined, file: undefined, session: undefined }));
  // Each error key's field, so a failed Run can move the cursor to the first one.
  const fields = useRef<Record<string, Form.ItemReference | null>>({});
  const fieldRef = (key: string) => (r: Form.ItemReference | null) => {
    fields.current[key] = r;
  };
  // Session lives under Advanced: when it is the field to fix and Advanced is closed, open it and
  // focus once the field is rendered.
  const [focusNext, setFocusNext] = useState<string>();
  useEffect(() => {
    if (!focusNext) return;
    fields.current[focusNext]?.focus();
    setFocusNext(undefined);
  }, [focusNext, advanced]);

  // A pattern run is a one-step chain as far as variables go; each system.md is read once per form.
  const steps = useMemo(() => workflow?.steps ?? (pattern ? [{ pattern }] : []), []);
  const systemFor = useMemo(() => {
    const mds = new Map(steps.map((s) => [s.pattern, systemPromptFor(s.pattern)]));
    return (name: string) => mds.get(name);
  }, [steps]);
  const variables = useMemo(() => unionVariables(steps, systemFor), [systemFor]);
  const { data: lists } = usePromise(async () => {
    const [strategies, contexts, transcribeModels] = await Promise.all([
      orEmpty(loadStrategies(p.fabricPath)),
      orEmpty(loadContexts(p.fabricPath)),
      orEmpty(loadTranscriptionModels(p.fabricPath)),
    ]);
    return { strategies, contexts, transcribeModels };
  });
  const { rows } = useModelRows(p.fabricPath);

  const modelRows = rows ?? [];
  const vendors = useMemo(() => [...new Set(modelRows.map((r) => r.vendor))], [rows]);
  const modelGroups = useMemo(
    () => groupByVendor(vendor ? modelRows.filter((r) => r.vendor === vendor) : modelRows),
    [rows, vendor],
  );

  // Split so typing in the text field never re-reads a chosen file.
  const fromFile = useMemo((): { input: Input; fileError?: string } | undefined => {
    if (!files[0]) return undefined;
    // An open run's file stays the one it ran on: classified anew, a link put in its place would be followed.
    if (openInput && "path" in openInput && files[0] === openInput.path)
      return { input: { kind: openInput.kind, path: openInput.path } };
    try {
      return { input: classifyFile(files[0]) };
    } catch (e) {
      return { input: { kind: "none" }, fileError: errorText(e) };
    }
  }, [files]);
  const fromText = useMemo((): Input => {
    if (!text.trim()) return { kind: "none" };
    // An open run's input goes again as it went, not classified anew: a page whose text is one URL stays text.
    if (openInput && text === startText) return openInput;
    // Page text from Run on Current Tab is never fetched: a page whose text is one URL stays text.
    // A YouTube tab hands over its URL (text === url), which is classified as before.
    const asTab = resolved.source === "tab" && text === startText && text !== resolved.url;
    const input: Input = asTab ? { kind: "text", text } : classifyText(text);
    // A tab's saved answer is named by its site, never the page's first words, often its title (ISC-142.8).
    const subject =
      resolved.source === "tab" ? tabSite(resolved.url) : openInput?.kind === "text" ? openInput.subject : undefined;
    return subject && input.kind === "text" ? { ...input, subject } : input;
  }, [text]);
  const { input, fileError } = fromFile ?? { input: fromText };

  const longInput = isLong(input);
  // A past run's place comes back: History's when it was in the background, an open run's when it isn't what the
  // form would pick for that input. Otherwise the input decides.
  const [backgroundChoice, setBackground] = useState<boolean | undefined>(() => {
    if (!open) return past && !isForeground(past) ? true : undefined;
    const usual = isLong(open.spec.input) && p.longInputs === "background";
    return open.background === undefined || open.background === usual ? undefined : open.background;
  });
  // A Raycast AI run needs Raycast open (the background wrapper is a shell process with no AI.ask).
  const background = !onRaycastAI && (backgroundChoice ?? (longInput && p.longInputs === "background"));
  // This run's Save Folder; Preferences hold the default. A picker can only show a folder that exists.
  const [runFolder, setRunFolder] = useState<string[]>(() => pickerSeed(open?.outputFolder ?? p.outputFolder));

  const filledFrom = open
    ? `Filled from: this run's input (${open.inputLabel}).`
    : resolved.source === "none"
      ? "Nothing was selected or copied. Type, paste or choose a file."
      : `Filled from: ${sourceLabel(resolved)}.`;
  // Where the input in the form now comes from: the launch source only until the user changes it.
  const untouched = files[0] ? files[0] === start.files[0] : !start.files.length && text === startText;
  const origin = untouched
    ? filledFrom
    : files[0]
      ? "Filled from: the file you chose."
      : text.trim()
        ? "Filled from: this box (you edited it)."
        : "";
  // A file wins over the text (fromFile above); say so on the form's face, not only in the file field's tooltip.
  const ignored = fromFile && fromText.kind !== "none" && "The text above isn't used while a file is chosen.";

  function spec(dryRun: boolean): RunSpec | undefined {
    const e: Record<string, string | undefined> = {};
    // A file fabric can't read is the file's error alone; the text field is fine.
    if (input.kind === "none" && !fileError) e.text = "Give a URL, some text or a file.";
    if (fileError) e.file = fileError;
    for (const v of variables) if (!vars[v]?.trim()) e[`var:${v}`] = "fabric needs a value for this";
    if (mode !== "workflow" && session && !isPlainName(session)) e.session = "Letters, digits, _ . - only";
    if (thinking === "tokens" && !isThinking(thinkingTokens.trim())) e.thinking = "A whole number from 1 to 999999";
    const chosen = profiles.find((x) => x.name === profile);
    if (onRaycastAI) {
      // Each of these would be dropped without a word on Raycast AI, so it is refused instead.
      if (!canUseRaycastAI()) e.model = "Raycast AI isn't available on this account: pick another model";
      if (input.kind === "image") e.file = "Raycast AI can't see images here: pick another model for an image";
      if (session) e.session = "Raycast AI can't continue a fabric session";
      if (thinking) e.model = "Raycast AI has no Thinking setting: set Thinking to Model default";
      else if (search) e.model = "Raycast AI can't search the web: untick Web Search";
      else if (chosen?.model) e.model = "The chosen Config's model would replace Raycast AI";
      else if (chosen?.aiDropped?.length)
        e.model = `Raycast AI would ignore the chosen Config's ${chosen.aiDropped.join(" and ")}: pick another Config or model`;
    }
    setErrors(e);
    const bad = Object.keys(e).filter((k) => e[k]);
    if (bad.length) {
      // The field can sit above the visible part of the form, so the cursor goes to the first one
      // (keys are set in form order) and the toast names them all.
      if (ADVANCED.has(bad[0]) && !advanced) {
        setAdvanced(true);
        setFocusNext(bad[0]);
      } else fields.current[bad[0]]?.focus();
      showToast({
        style: Toast.Style.Failure,
        title: "Can't run yet",
        message: `Check ${bad.map(fieldTitle).join(", ")}`,
      });
      return undefined;
    }

    let finalInput = input;
    if (input.kind === "youtube") finalInput = { ...input, timestamps: ytMode === "timestamps", comments, metadata };
    if (input.kind === "media" && transcribeModel) finalInput = { ...input, transcribeModel };
    const prof = profiles.find((x) => x.name === profile);
    // The vendor goes only with a chosen model: the Vendor dropdown alone just narrows the list. With no model
    // picked here or in the Config, the Default Model applies where Raycast AI can take the run (ISC-141).
    const pair =
      parsePairKey(model) ??
      (prof?.model || model === FABRIC_KEY
        ? undefined
        : runModel(undefined, {
            defaultModel: mode === "pattern" ? p.defaultModel : undefined,
            aiAvailable,
            input: finalInput,
            background,
            patternChars:
              filledLength((pattern && systemFor(pattern)) || "", vars) +
              ((context && readText(join(CONTEXTS_DIR, context))) || "").length,
            // A Config whose settings Raycast AI would drop is refused when Raycast AI is picked; as a default it
            // just isn't used (ISC-141.1).
            needsFabric: !!(session || thinking || search || prof?.aiDropped?.length),
          }));
    return {
      input: finalInput,
      pattern: workflow ? undefined : pattern,
      workflow,
      variables: workflowVariableValues(steps, systemFor, vars),
      profile: prof ? { path: prof.path, model: prof.model, vendor: prof.vendor } : undefined,
      strategy: strategy || undefined,
      context: context || undefined,
      // fabric ignores --session beside --workflow; argv refuses the pair, so a chain never sends one.
      session: (mode !== "workflow" && session) || undefined,
      model: pair?.model,
      vendor: pair?.vendor,
      thinking: thinking === "tokens" ? thinkingTokens.trim() : thinking || undefined,
      search,
      dryRun,
    };
  }

  async function go(dryRun: boolean) {
    const s = spec(dryRun);
    if (!s) return;
    try {
      recheckFile(s.input);
    } catch (err) {
      return void showFailureToast(err, { title: "Can't run on that file", message: errorText(err) });
    }
    // The form can stay open for as long as the user likes: fabric reads the file at spawn, so it is read here too.
    // Only the steps this form was built from run; anything else (a path, a new variable) is refused.
    if (workflow) {
      const now = readWorkflow(workflow.path);
      const why = !now.ok
        ? now.reason
        : JSON.stringify(now.workflow.steps) !== JSON.stringify(workflow.steps)
          ? "the chain changed since this form opened; open it again"
          : undefined;
      if (why) return void showToast({ style: Toast.Style.Failure, title: "Can't run this chain", message: why });
    }
    // Same rule as the Detected row's origin: the launch source only while the box is untouched.
    const label = files[0]
      ? `File: ${files[0].split("/").pop()}`
      : untouched
        ? (open?.inputLabel ?? savedLabel(resolved))
        : "Typed in the run form";
    await startRun(
      push,
      {
        fabricPath: p.fabricPath,
        spec: s,
        inputLabel: label,
        output,
        target: open ? open.target : resolved.app,
        background,
        outputFolder: runFolder[0] ?? p.outputFolder,
      },
      onRun,
    );
  }

  return (
    <Form
      navigationTitle={
        mode === "session" ? `Continue ${initialSession ?? "session"}` : `Run ${workflow?.name ?? pattern}`
      }
      isLoading={!lists}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run" icon={Icon.Play} onSubmit={() => go(false)} />
          <Action
            title="Preview Prompt"
            icon={Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
            onAction={() => go(true)}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title={mode === "session" ? "Continue" : "Run"}
        text={
          workflow
            ? `${workflow.name}: ${stepsText(workflow.steps)}`
            : (pattern ?? `Session ${initialSession}: your input is added to the conversation.`)
        }
      />
      <Form.TextArea
        id="text"
        ref={fieldRef("text")}
        title={FIELD_TITLE.text}
        placeholder="https://www.youtube.com/watch?v=… or any text"
        value={text}
        onChange={(v) => {
          setText(v);
          setErrors((e) => ({ ...e, text: undefined }));
        }}
        error={errors.text}
        info={filledFrom}
      />
      <Form.FilePicker
        id="file"
        ref={fieldRef("file")}
        title={FIELD_TITLE.file}
        allowMultipleSelection={false}
        value={files}
        onChange={(v) => {
          setFiles(v);
          setErrors((e) => ({ ...e, file: undefined, text: undefined }));
        }}
        error={errors.file ?? fileError}
        info="Text, image, audio or video. A file wins over the text above."
      />
      <Form.Description
        title="Detected"
        text={[`${describeInput(input)}.`, origin, ignored].filter(Boolean).join(" ")}
      />
      {past && (
        <Form.Description
          title="Past Run"
          text={`Its input was: ${past.inputLabel}. Inputs aren't kept, so check the one above.`}
        />
      )}
      {goneConfig && !profile && (
        <Form.Description
          title="Config Missing"
          text={[
            `This run used the Config ${basename(goneConfig.path, ".yaml")}, which was deleted or renamed.`,
            goneConfig.model &&
              (goneConfig.vendor
                ? `Model starts on the one it named, ${modelLabel(goneConfig.model, goneConfig.vendor)}.`
                : `It named the model ${goneConfig.model}: pick it under Model.`),
            "Its other settings aren't used.",
          ]
            .filter(Boolean)
            .join(" ")}
        />
      )}

      {input.kind === "youtube" && (
        <>
          <Form.Dropdown id="ytMode" title="YouTube" value={ytMode} onChange={setYtMode}>
            <Form.Dropdown.Item value="transcript" title="Transcript" />
            <Form.Dropdown.Item value="timestamps" title="Transcript with timestamps" />
          </Form.Dropdown>
          <Form.Checkbox id="comments" title="Also Include" label="Comments" value={comments} onChange={setComments} />
          <Form.Checkbox id="metadata" label="Metadata" value={metadata} onChange={setMetadata} />
          <Form.Description text="Comments and metadata need a YouTube API key in fabric." />
        </>
      )}
      {input.kind === "media" && (
        <Form.Dropdown
          id="transcribeModel"
          title="Transcription Model"
          value={transcribeModel}
          onChange={setTranscribeModel}
          info="Transcription needs an OpenAI or Gemini key in fabric."
        >
          <Form.Dropdown.Item value="" title="Let fabric choose" />
          {withPast(lists?.transcribeModels, wasTranscribe).map((m) => (
            <Form.Dropdown.Item key={m} value={m} title={m} />
          ))}
        </Form.Dropdown>
      )}

      <Form.Separator />
      {variables.length === 0 ? (
        <Form.Description title="Variables" text={`None for this ${mode === "workflow" ? "chain" : "pattern"}.`} />
      ) : (
        variables.map((v) => (
          <Form.TextField
            key={v}
            id={`var:${v}`}
            ref={fieldRef(`var:${v}`)}
            title={v}
            placeholder={`Value for {{${v}}}`}
            value={vars[v] ?? ""}
            error={errors[`var:${v}`]}
            onChange={(val) => {
              setVars((s) => dict(s, { [v]: val }));
              setErrors((e) => ({ ...e, [`var:${v}`]: undefined }));
            }}
          />
        ))
      )}

      <Form.Separator />
      {onRaycastAI ? (
        <Form.Description title="Run in Background" text="Raycast AI runs stay in Raycast until the answer is in." />
      ) : (
        <Form.Checkbox
          id="background"
          title="Run in Background"
          label="You can close Raycast"
          value={background}
          onChange={setBackground}
          info="On by default for web pages, YouTube and audio/video."
        />
      )}
      {background && (
        <Form.FilePicker
          id="runFolder"
          title="Save Folder"
          allowMultipleSelection={false}
          canChooseDirectories
          canChooseFiles={false}
          value={runFolder}
          onChange={setRunFolder}
          info="Where this run's answer is saved. Preferences › Save Folder is the default."
        />
      )}
      <Form.Dropdown
        id="output"
        title="When a Run Finishes"
        value={output}
        onChange={(v) => setOutput(v as OutputMode)}
      >
        {(Object.keys(OUTPUT_LABEL) as OutputMode[]).map((k) => (
          <Form.Dropdown.Item key={k} value={k} title={OUTPUT_LABEL[k]} />
        ))}
      </Form.Dropdown>

      <Form.Checkbox id="advanced" label="Show Advanced Options" value={advanced} onChange={setAdvanced} />
      {advanced && (
        <>
          <Form.Dropdown
            id="profile"
            title="Config"
            value={profile}
            onChange={(v) => {
              setProfile(v);
              setErrors((e) => ({ ...e, model: undefined }));
            }}
          >
            <Form.Dropdown.Item value="" title="None" />
            {profiles.map((x) => (
              <Form.Dropdown.Item key={x.name} value={x.name} title={x.name} />
            ))}
          </Form.Dropdown>
          <Form.Dropdown id="strategy" title="Strategy" value={strategy} onChange={setStrategy}>
            <Form.Dropdown.Item value="" title="None" />
            {withPast(lists?.strategies, was.strategy).map((s) => (
              <Form.Dropdown.Item key={s} value={s} title={s} />
            ))}
          </Form.Dropdown>
          <Form.Dropdown id="context" title="Context" value={context} onChange={setContext}>
            <Form.Dropdown.Item value="" title="None" />
            {withPast(lists?.contexts, was.context).map((c) => (
              <Form.Dropdown.Item key={c} value={c} title={c} />
            ))}
          </Form.Dropdown>
          {mode !== "workflow" && (
            <Form.TextField
              id="session"
              ref={fieldRef("session")}
              title={FIELD_TITLE.session}
              placeholder="New or existing session name"
              value={session}
              error={errors.session}
              onChange={(v) => {
                setSession(v);
                setErrors((e) => ({ ...e, session: undefined }));
              }}
            />
          )}
          <Form.Dropdown
            id="vendor"
            title="Vendor"
            value={vendor}
            onChange={(v) => {
              setVendor(v);
              // A model under another vendor would no longer be in the list. Resetting it is a Model change,
              // so it clears what a Model change clears (ISC-138.1).
              // Raycast AI sits outside the vendor list, so a vendor choice leaves it in place (ISC-140.4).
              // So does fabric's default, whose blank would mean Raycast AI.
              if (v && model !== AI_KEY && model !== FABRIC_KEY && parsePairKey(model)?.vendor !== v) {
                setModel("");
                clearModelErrors();
              }
            }}
            info="Narrows the Model list. Sent only with a model."
          >
            <Form.Dropdown.Item value="" title="Any vendor" />
            {vendors.map((v) => (
              <Form.Dropdown.Item key={v} value={v} title={v} />
            ))}
          </Form.Dropdown>
          <Form.Dropdown
            id="model"
            ref={fieldRef("model")}
            title="Model"
            value={model}
            error={errors.model}
            onChange={(v) => {
              setModel(v);
              // Raycast skips onSubmit while any field shows an error, so a refusal tied to the model
              // (Raycast AI's image and session ones included) goes with the change; Run re-checks.
              clearModelErrors();
            }}
            info={
              workflow
                ? "Used by steps that set no model of their own; a step's model wins. A config's model wins over this."
                : `${pinned ? `Pinned for ${pattern}: ${pinned.model} (${pinned.vendor}). ` : ""}A config's model wins over this. ${defaultIsAI ? '"Default: Raycast AI" uses Raycast AI where it can take the run, else fabric\'s default.' : '"Let fabric choose" uses fabric\'s per-pattern setting, else its default.'}`
            }
          >
            <Form.Dropdown.Item value="" title={defaultIsAI ? "Default: Raycast AI" : "Let fabric choose"} />
            {keepsFabric && <Form.Dropdown.Item value={FABRIC_KEY} title="fabric's default" />}
            {/* The pin, or a past run's model, is an item until the list holds it: while `-L` loads (up to ~1 s) and
                when fabric no longer lists it. A value with no matching item could be reset by Raycast (review, 2026-10-19). */}
            {(aiAvailable || (firstModel && pairKey(firstModel) === AI_KEY)) && (
              <Form.Dropdown.Section title="Raycast AI">
                <Form.Dropdown.Item value={AI_KEY} title={aiAvailable ? "Raycast AI" : "Raycast AI (unavailable)"} />
              </Form.Dropdown.Section>
            )}
            {firstModel &&
              pairKey(firstModel) !== AI_KEY &&
              !modelRows.some((r) => pairKey(r) === pairKey(firstModel)) && (
                <Form.Dropdown.Item
                  value={pairKey(firstModel)}
                  title={`${firstModel.model} (${again ? "past run" : "pinned"}; ${firstModel.vendor} doesn't list it)`}
                />
              )}
            {modelGroups.map(([v, rows]) => (
              <Form.Dropdown.Section key={v} title={v}>
                {rows.map((r) => (
                  <Form.Dropdown.Item key={pairKey(r)} value={pairKey(r)} title={r.model} />
                ))}
              </Form.Dropdown.Section>
            ))}
          </Form.Dropdown>
          <Form.Dropdown
            id="thinking"
            title="Thinking"
            value={thinking}
            onChange={(v) => {
              setThinking(v);
              // Raycast AI's Thinking refusal sits on Model, so it clears here too.
              setErrors((e) => ({ ...e, thinking: undefined, model: undefined }));
            }}
            info="How hard the model reasons. A token count works for Anthropic and Gemini models."
          >
            <Form.Dropdown.Item value="" title="Model default" />
            {THINKING_LEVELS.map((t) => (
              <Form.Dropdown.Item key={t} value={t} title={t[0].toUpperCase() + t.slice(1)} />
            ))}
            <Form.Dropdown.Item value="tokens" title="Token count…" />
          </Form.Dropdown>
          {thinking === "tokens" && (
            <Form.TextField
              id="thinkingTokens"
              ref={fieldRef("thinking")}
              title={FIELD_TITLE.thinking}
              placeholder="e.g. 4096"
              value={thinkingTokens}
              error={errors.thinking}
              onChange={(v) => {
                setThinkingTokens(v);
                setErrors((e) => ({ ...e, thinking: undefined }));
              }}
            />
          )}
          <Form.Checkbox
            id="search"
            title="Web Search"
            label="Let the model search the web"
            value={search}
            onChange={(v) => {
              setSearch(v);
              setErrors((e) => ({ ...e, model: undefined }));
            }}
            info="Anthropic, OpenAI, Gemini and Grok models only."
          />
        </>
      )}
    </Form>
  );
}
