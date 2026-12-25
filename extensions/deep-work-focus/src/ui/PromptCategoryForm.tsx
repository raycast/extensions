import {
  Action,
  ActionPanel,
  AI,
  type Application,
  environment,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { saveCategory } from "../lib/catalog.ts";
import {
  aiPromptFor,
  mergeSuggestions,
  parseAISuggestion,
  suggestCategoryLocally,
  type CategorySuggestion,
} from "../lib/suggest-category.ts";
import type { Category } from "../lib/types.ts";
import { parseSitesText } from "../lib/validate.ts";
import { showErrorToast } from "./raycast.ts";
import { RuleFields } from "./RuleFields.tsx";

export function PromptCategoryForm({
  applications,
  catalogRev,
  onSaved,
}: {
  applications: Application[];
  catalogRev: number;
  onSaved: (category?: Category) => void;
}) {
  const { pop } = useNavigation();
  const [prompt, setPrompt] = useState("");
  const [promptError, setPromptError] = useState<string | undefined>();
  const [suggestion, setSuggestion] = useState<CategorySuggestion | null>(null);
  const [name, setName] = useState("");
  const [apps, setApps] = useState<string[]>([]);
  const [sitesText, setSitesText] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [sitesError, setSitesError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    const p = prompt.trim();
    if (!p) {
      setPromptError("Describe the category, e.g. “Crypto & trading”.");
      return;
    }
    setPromptError(undefined);
    setBusy(true);
    const local = suggestCategoryLocally(p, applications);
    let result = local;
    let usedAI = false;
    try {
      if (environment.canAccess(AI)) {
        const reply = await AI.ask(aiPromptFor(p, applications), { creativity: 0.2 });
        const parsed = parseAISuggestion(reply, applications);
        if (parsed) {
          result = mergeSuggestions(local, parsed);
          usedAI = true;
        }
      }
    } catch {
      // Fall back to the local matcher.
    }
    setSuggestion(result);
    setName(result.name);
    setApps(result.apps);
    setSitesText(result.sites.join("\n"));
    setBusy(false);
    await showToast({
      style: Toast.Style.Success,
      title: usedAI ? "Suggested with Raycast AI + local catalog" : "Suggested from local catalog",
      message: result.apps.length + " apps · " + result.sites.length + " websites. Review, edit, then save.",
    });
  };

  const save = async () => {
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 120) {
      setNameError("Enter a category name (1-120 characters).");
      return;
    }
    const parsedSites = parseSitesText(sitesText);
    if (parsedSites.invalid.length > 0) {
      setSitesError("Invalid website pattern: " + parsedSites.invalid[0]);
      return;
    }
    try {
      const { category } = await saveCategory(
        environment.supportPath,
        { name: trimmedName, apps, sites: parsedSites.sites },
        catalogRev,
      );
      await showToast({ style: Toast.Style.Success, title: "Category Created", message: trimmedName });
      onSaved(category);
      pop();
    } catch (err) {
      await showErrorToast("Could Not Save Category", (err as Error).message);
    }
  };

  return (
    <Form
      isLoading={busy}
      navigationTitle="Create Category from Prompt"
      actions={
        <ActionPanel>
          <Action title="Generate Suggestions" icon={Icon.Stars} onAction={generate} />
          {suggestion && <Action.SubmitForm title="Save Category" icon={Icon.Check} onSubmit={save} />}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="prompt"
        title="Describe Category"
        placeholder="e.g. Crypto & trading, Design inspiration, Sports & news"
        value={prompt}
        error={promptError}
        onChange={(v) => {
          setPrompt(v);
          setPromptError(undefined);
        }}
        info="When available, Raycast AI receives your prompt and up to 400 installed app names. Otherwise, suggestions use the local catalog."
      />
      <Form.Separator />
      {suggestion ? (
        <>
          <Form.TextField
            id="name"
            title="Category Name"
            value={name}
            error={nameError}
            onChange={(v) => {
              setName(v);
              setNameError(undefined);
            }}
          />
          <RuleFields
            applications={applications}
            apps={apps}
            onAppsChange={setApps}
            sitesText={sitesText}
            onSitesTextChange={(v) => {
              setSitesText(v);
              setSitesError(undefined);
            }}
            sitesError={sitesError}
          />
        </>
      ) : (
        <Form.Description
          title="Suggestions"
          text="Nothing generated yet. Describe a category and run Generate Suggestions."
        />
      )}
    </Form>
  );
}
