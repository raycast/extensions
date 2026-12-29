import { Action, ActionPanel, Form, Icon, Keyboard, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import type { SearchEngine } from "./types";
import { getCustomSearchEngines, addCustomSearchEngine } from "./data/custom-search-engines";
import { getBuiltinSearchEngine, getCustomSearchEnginesByTrigger } from "./data/search-engines";
import { useDefaultSearchEngine } from "./data/cache";
import { isValidUrl } from "./utils";
import { platform } from "os";
import { getEngineTriggerPreference } from "./preferences";

type AddCustomSearchEngineProps = {
  engine?: SearchEngine;
  onEngineAdded: () => void;
};

export default function AddCustomSearchEngine({ engine, onEngineAdded }: AddCustomSearchEngineProps) {
  const { triggerPrefix, warning } = getEngineTriggerPreference();
  const isWindows = platform() === "win32";
  const { pop } = useNavigation();
  const [defaultSearchEngine, setDefaultSearchEngine] = useDefaultSearchEngine();
  const [nameError, setNameError] = useState<string | undefined>();
  const [triggerError, setTriggerError] = useState<string | undefined>();
  const [urlErrors, setUrlErrors] = useState<Record<number, string | undefined>>({});
  const [urls, setUrls] = useState<string[]>(() => {
    if (engine?.urls && engine.urls.length > 0) {
      return engine.urls;
    }
    return engine?.u ? [engine.u] : [""];
  });

  const isEditing = engine?.isCustom === true;

  const handleSubmit = async (values: {
    name: string;
    trigger: string;
    aliases?: string;
    url: string;
    domain: string;
    category?: string;
    subcategory?: string;
    [key: string]: string | undefined;
  }) => {
    // Validation
    let hasErrors = false;
    const normalize = (value: string) => value.trim().toLowerCase().replace(/^!/, "");
    const cleanedTrigger = normalize(values.trigger);
    const aliases = (values.aliases?.trim() || "")
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(normalize);
    const triggers = [cleanedTrigger, ...aliases];

    if (!values.name.trim()) {
      setNameError("Name is required");
      hasErrors = true;
    } else {
      setNameError(undefined);
    }

    if (!values.trigger.trim()) {
      setTriggerError("Trigger is required");
      hasErrors = true;
    } else if (new Set(triggers).size !== triggers.length) {
      setTriggerError("Each trigger and alias must be unique");
      hasErrors = true;
    } else if (triggers.some((t) => !getBuiltinSearchEngine(t) && !/^[a-z0-9_-]+$/.test(t))) {
      setTriggerError("Use letters, numbers, hyphens, underscores, or an existing built-in trigger");
      hasErrors = true;
    } else {
      setTriggerError(undefined);
    }

    const newUrlErrors: Record<number, string | undefined> = {};
    const validUrls: string[] = [];

    for (let i = 0; i < urls.length; i++) {
      const urlValue = values[`url_${i}`]?.trim() || "";

      if (!urlValue) {
        newUrlErrors[i] = "URL is required";
        hasErrors = true;
      } else if (
        !isValidUrl(urlValue.replace("{{{s}}}", "test")) ||
        (!urlValue.includes("{{{s}}}") && !/^https?:\/\//i.test(urlValue))
      ) {
        newUrlErrors[i] = "Invalid URL format";
        hasErrors = true;
      } else {
        validUrls.push(urlValue);
      }
    }

    setUrlErrors(newUrlErrors);

    if (hasErrors) {
      return;
    }

    const existingEngines = getCustomSearchEngines();

    const occupied = getCustomSearchEnginesByTrigger(existingEngines.filter((e) => !isEditing || e.t !== engine.t));
    if (triggers.some((t) => occupied.has(t))) {
      setTriggerError("A custom search engine with this trigger already exists");
      return;
    }

    const newEngine: SearchEngine = {
      s: values.name.trim(),
      d: new URL(validUrls[0].trim()).hostname,
      t: cleanedTrigger,
      ts: aliases.length ? aliases : undefined,
      u: validUrls[0].trim(),
      urls: validUrls.length > 1 ? validUrls : undefined,
      c: (values.category?.trim() as SearchEngine["c"]) || "Online Services",
      sc: values.subcategory?.trim(),
      isCustom: true,
    };

    try {
      addCustomSearchEngine(newEngine, isEditing ? engine.t : newEngine.t);
      if (isEditing && defaultSearchEngine?.isCustom && defaultSearchEngine.t === engine.t) {
        setDefaultSearchEngine(newEngine);
      }
      onEngineAdded?.();
      pop();

      await showToast({
        style: Toast.Style.Success,
        title: isEditing ? "Search engine updated" : "Search engine added",
        message: `${triggerPrefix}${newEngine.t}`,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Failed to save search engine" });
    }
  };

  const addUrl = () => {
    setUrls([...urls, ""]);
  };

  const removeUrl = (index: number) => {
    if (urls.length > 1) {
      setUrls(urls.filter((_, i) => i !== index));
      const newUrlErrors = { ...urlErrors };
      delete newUrlErrors[index];
      setUrlErrors(newUrlErrors);
    }
  };

  const updateUrl = (index: number, value: string) => {
    const newUrls = [...urls];
    newUrls[index] = value;
    setUrls(newUrls);

    if (urlErrors[index]) {
      const newUrlErrors = { ...urlErrors };
      delete newUrlErrors[index];
      setUrlErrors(newUrlErrors);
    }
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.SubmitForm
              title={isEditing ? "Update Search Engine" : "Add Search Engine"}
              onSubmit={handleSubmit}
            />
            <Action title="Cancel" icon={Icon.XMarkCircle} onAction={pop} />
          </ActionPanel.Section>
          <ActionPanel.Section title="URL Management">
            <Action
              title="Add Another URL"
              icon={Icon.Plus}
              shortcut={Keyboard.Shortcut.Common.New}
              onAction={addUrl}
            />
            {urls.length > 1 && (
              <Action
                title="Remove Last URL"
                icon={Icon.Minus}
                shortcut={{
                  macOS: { modifiers: ["cmd"], key: "backspace" },
                  Windows: { modifiers: ["ctrl"], key: "backspace" },
                }}
                onAction={() => removeUrl(urls.length - 1)}
              />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      {warning && <Form.Description title="Invalid Engine Trigger Prefix" text={warning} />}
      <Form.TextField
        id="name"
        title="Name"
        placeholder="e.g., My Custom Search"
        defaultValue={engine?.s || ""}
        error={nameError}
        onChange={() => setNameError(undefined)}
      />
      <Form.TextField
        id="trigger"
        title="Trigger"
        placeholder={`e.g., mycustom (use as ${triggerPrefix}mycustom)`}
        defaultValue={engine?.t || ""}
        error={triggerError}
        onChange={() => setTriggerError(undefined)}
      />
      <Form.TextField
        id="aliases"
        title="Additional Triggers"
        placeholder="e.g., ratings, movies"
        defaultValue={isEditing ? engine.ts?.join(", ") : ""}
        onChange={() => setTriggerError(undefined)}
      />
      {urls.map((url, index) => (
        <Form.TextField
          key={index}
          id={`url_${index}`}
          title={urls.length > 1 ? `Search URL ${index + 1}` : "Search URL"}
          placeholder="https://example.com/search?q={{{s}}}"
          defaultValue={url}
          error={urlErrors[index]}
          onChange={(value) => updateUrl(index, value)}
        />
      ))}
      <Form.Description
        text={
          urls.length > 1
            ? `💡 Press ${isWindows ? "Ctrl+N" : "Cmd+N"} to add more URLs, ${isWindows ? "Ctrl+Backspace" : "Cmd+Backspace"} to remove the last one. Multiple URLs will open in separate tabs.`
            : `💡 Press ${isWindows ? "Ctrl+N" : "Cmd+N"} to add more search URLs (will open in separate tabs).`
        }
      />
      <Form.TextField
        id="category"
        title="Category"
        placeholder="e.g., Tech, Entertainment, etc. (optional)"
        defaultValue={engine?.c || ""}
      />
      <Form.TextField
        id="subcategory"
        title="Subcategory"
        placeholder="e.g., Tools, Search, etc. (optional)"
        defaultValue={engine?.sc || ""}
      />
      <Form.Separator />
      <Form.Description text="Use {{{s}}} for the search query or enter a fixed web URL to open it unchanged." />
    </Form>
  );
}
