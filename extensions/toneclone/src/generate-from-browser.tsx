import { useInitialLoad } from "./utils/use-initial-load";
import { browserSource, pagePreview } from "./utils/browser-source";
import { signOut } from "./auth";
import { withAuthentication } from "./components/AuthenticationGate";
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  showToast,
  Toast,
  showHUD,
  useNavigation,
  closeMainWindow,
  popToRoot,
  openExtensionPreferences,
  BrowserExtension,
  open,
  getFrontmostApplication,
  type KeyEquivalent,
} from "@raycast/api";
import { primaryShortcut } from "./utils/shortcuts";
import { useCallback, useState } from "react";
import { api } from "./api";
import { Persona, QueryRequest, QueryPreset, KnowledgeCard } from "./types";
import { savePersonaKnowledgeCards, saveDomainPersona, saveAppPersona, saveLastPersona } from "./preferences";
import { getPersonaIcon } from "./utils/persona";
import { usePersonaCards } from "./utils/use-persona-cards";
import { loadInitialData } from "./utils/data-loader";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { failureToast } from "./utils/usage-limit";
import { extensionDeeplink } from "./utils/deeplink";

interface GenerateFromBrowserFormValues {
  personaId: string;
  prompt: string;
  knowledgeCardIds: string[];
  browserContent: string;
}

function GenerateFromBrowserForm() {
  const { push } = useNavigation();
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const {
    personaId: currentPersona,
    cards: knowledgeCards,
    ids: selectedKnowledgeCards,
    initialize,
    change: handlePersonaChange,
    select: setSelectedKnowledgeCards,
    snapshot,
    loading: loadingCards,
    failed: cardsFailed,
  } = usePersonaCards(personas);
  const [, setActiveApp] = useState<string>("Unknown");
  const [activeTab, setActiveTab] = useState<string>("No tab info");
  const [browserAvailable, setBrowserAvailable] = useState<boolean>(false);
  const [currentUrl, setCurrentUrl] = useState<string>("");
  const [presets, setPresets] = useState<QueryPreset[]>([]);
  const [promptValue, setPromptValue] = useState<string>("");
  const [editableBrowserContent, setEditableBrowserContent] = useState<string>("");

  const handleSignOut = useCallback(async () => {
    try {
      // Clear OAuth credentials and remembered account choices
      await signOut();

      // Clear API key cache
      api.clearApiKeyCache();

      await showToast({
        style: Toast.Style.Success,
        title: "Signed out",
        message: "You have been signed out of ToneClone",
      });

      // Force reload by navigating back to root
      await popToRoot();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Sign out failed",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }, []);

  // Load browser extension data
  const loadBrowserData = useCallback(async () => {
    try {
      // Get active tab info
      const tabs = await BrowserExtension.getTabs();
      const activeTabInfo = tabs.find((tab) => tab.active);

      if (activeTabInfo) {
        const { label, url } = browserSource(activeTabInfo.url);
        setCurrentUrl(url);
        setActiveTab(label);

        // Get tab content as markdown
        try {
          const content = await BrowserExtension.getContent({
            format: "markdown",
            tabId: activeTabInfo.id,
          });
          setEditableBrowserContent(pagePreview(content, activeTabInfo.url));
          setBrowserAvailable(true);
          return url;
        } catch (contentError) {
          console.warn("Could not get tab content:", contentError);
          setBrowserAvailable(false);
        }
      } else {
        setActiveTab("No active tab found");
        setCurrentUrl("");
        setBrowserAvailable(false);
      }
    } catch (error) {
      console.warn("Browser extension not available:", error);
      setActiveTab("Browser extension not available");
      setCurrentUrl("");
      setBrowserAvailable(false);
    }
  }, []);

  const handlePresetSelect = useCallback((preset: QueryPreset) => {
    setPromptValue(preset.prompt);
  }, []);

  // Check if the selected persona is built-in
  const selectedPersona = personas.find((p) => p.personaId === currentPersona);
  const isBuiltInPersona = selectedPersona?.isBuiltIn || false;

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);

      // Load browser extension data for context
      const url = await loadBrowserData();

      const data = await loadInitialData({
        command: "generate-browser",
        url,
        loadKnowledgeCards: true,
      });

      setPersonas(data.personas);
      setPresets(data.presets);
      setActiveApp(data.frontmostApp?.name || "Unknown");

      if (data.selectedPersonaId) {
        initialize(data.selectedPersonaId, data.knowledgeCards, data.defaultKnowledgeCards, data.cardsFailed);
      }
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to load data",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [loadBrowserData, initialize]);

  useInitialLoad(loadData);

  const handleSubmit = useCallback(
    async (values: GenerateFromBrowserFormValues) => {
      if (cardsFailed && currentPersona === values.personaId) {
        await handlePersonaChange(currentPersona);
        return;
      }
      const active = snapshot(values.personaId);
      if (!active) {
        await showToast({ style: Toast.Style.Failure, title: "Wait for the selected persona to load" });
        return;
      }
      if (!values.personaId || !promptValue.trim()) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Missing Information",
          message: "Please select a persona and enter a prompt to generate text",
        });
        return;
      }

      if (
        !browserAvailable ||
        !editableBrowserContent ||
        editableBrowserContent === "Browser extension not available"
      ) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Browser Context Required",
          message: "Please install the Raycast Browser Extension and ensure you have an active browser tab open",
        });
        return;
      }

      try {
        setIsSubmitting(true);

        // Save preferences - app-based, domain-based, and global for browser command
        try {
          const frontmostApp = await getFrontmostApplication();
          if (frontmostApp?.name) {
            await saveAppPersona("generate-browser", frontmostApp.name, values.personaId);
          }
        } catch (error) {
          console.warn("Could not save per-app persona preference:", error);
          // Continue anyway
        }

        if (currentUrl) {
          await saveDomainPersona("generate-browser", currentUrl, values.personaId);
        }
        await saveLastPersona("generate-browser", values.personaId);
        await savePersonaKnowledgeCards(values.personaId, active.ids || []);

        // Build query request with browser content as context
        const request: QueryRequest = {
          personaId: values.personaId,
          prompt: promptValue,
          // Don't include knowledge cards for built-in personas
          knowledgeCardIds: !isBuiltInPersona && active.ids.length > 0 ? active.ids : undefined,
          context: `Browser tab context:\nSource: ${activeTab}\n\nContent:\n${editableBrowserContent}`,
          parentUrl: currentUrl || undefined,
        };

        // Show toast message when generation starts
        await showToast({
          style: Toast.Style.Animated,
          title: "Generating text...",
          message: "Please wait while we create your content",
        });

        const response = await api.generateText(request);

        // Show success toast when generation completes
        await showToast({
          style: Toast.Style.Success,
          title: "Text generated successfully!",
          message: "Your content is ready",
        });

        push(
          <GeneratedTextDetail
            content={response.content}
            prompt={promptValue}
            personaName={personas.find((p) => p.personaId === values.personaId)?.name || "Unknown"}
            personaId={values.personaId}
            knowledgeCardIds={active.ids}
            personas={personas}
            knowledgeCards={knowledgeCards}
            browserContent={editableBrowserContent}
            activeTab={activeTab}
          />,
        );
      } catch (error) {
        await showToast(failureToast(error, "Generation Failed"));
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      personas,
      knowledgeCards,
      currentUrl,
      activeTab,
      editableBrowserContent,
      browserAvailable,
      push,
      promptValue,
      selectedKnowledgeCards,
      isBuiltInPersona,
      snapshot,
      cardsFailed,
      currentPersona,
      handlePersonaChange,
    ],
  );

  // Show prompt field immediately, even while loading
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={cardsFailed ? "Retry Loading Knowledge Cards" : "Write with ToneClone"}
            onSubmit={handleSubmit}
            icon="🌐"
            shortcut={primaryShortcut("return")}
          />
          {presets.length > 0 && (
            <ActionPanel.Section title="Quick Presets">
              {presets.slice(0, 5).map((preset, index) => {
                const shortcutKey = `${index + 1}` as KeyEquivalent;
                return (
                  <Action
                    key={preset.presetId || `preset-${index}`}
                    title={preset.name}
                    onAction={() => handlePresetSelect(preset)}
                    icon="📝"
                    shortcut={primaryShortcut(shortcutKey)}
                  />
                );
              })}
            </ActionPanel.Section>
          )}
          <ActionPanel.Section title="Presets">
            <Action
              title="Manage Presets"
              onAction={() => {
                open(extensionDeeplink("manage-presets"));
              }}
              icon="📝"
              shortcut={primaryShortcut("p", "shift")}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Account">
            <Action title="Sign out" onAction={handleSignOut} icon="🚪" shortcut={primaryShortcut("q", "shift")} />
            <Action
              title="Extension Preferences"
              onAction={openExtensionPreferences}
              icon="⚙️"
              shortcut={primaryShortcut(",", "shift")}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
      isLoading={isSubmitting || loadingCards}
    >
      <Form.TextArea
        id="prompt"
        title="Prompt"
        placeholder="Summarize this article into a 5-bullet TL;DR for busy executives."
        info="Describe what you want to do with the browser tab content"
        value={promptValue}
        onChange={setPromptValue}
      />

      {isLoading ? (
        <Form.Description text="Loading personas and knowledge..." />
      ) : personas.length === 0 ? (
        <Form.Description text="No personas found. Visit https://app.toneclone.ai to create your first persona." />
      ) : (
        <>
          <Form.Dropdown
            id="personaId"
            title="Persona"
            value={currentPersona}
            onChange={handlePersonaChange}
            info="Select the writing persona to use for generation"
          >
            {(personas || []).map((persona, index) => (
              <Form.Dropdown.Item
                key={persona.personaId || `persona-${index}`}
                value={persona.personaId}
                title={persona.name}
                icon={getPersonaIcon(persona)}
              />
            ))}
          </Form.Dropdown>

          {!isBuiltInPersona && knowledgeCards.length > 0 && (
            <Form.TagPicker
              key={`knowledgeCards-${currentPersona}-${knowledgeCards.length}`}
              id="knowledgeCardIds"
              title="Knowledge"
              value={selectedKnowledgeCards}
              onChange={setSelectedKnowledgeCards}
              info="Knowledge cards to apply"
            >
              {(knowledgeCards || []).map((knowledgeCard, index) => (
                <Form.TagPicker.Item
                  key={knowledgeCard.knowledgeCardId || `knowledgeCard-${index}`}
                  value={knowledgeCard.knowledgeCardId}
                  title={knowledgeCard.name}
                />
              ))}
            </Form.TagPicker>
          )}

          {cardsFailed && <Form.Description text="Could not load Knowledge Cards. Press Return to retry." />}
          {!cardsFailed && !loadingCards && !isBuiltInPersona && knowledgeCards.length === 0 && !isLoading && (
            <Form.Description text="No knowledge cards available for this persona." />
          )}
        </>
      )}

      {!browserAvailable ? (
        <Form.Description text="Browser extension not available. Please install the Raycast Browser Extension to use this command." />
      ) : (
        <Form.TextArea
          id="browserContent"
          title="Browser Content"
          placeholder="Browser tab content will appear here..."
          value={editableBrowserContent}
          onChange={setEditableBrowserContent}
          info="Content from the current browser tab. You can edit this before generating text."
        />
      )}

      <Form.Description text={`Browser Context: ${activeTab}`} />
    </Form>
  );
}

function GeneratedTextDetail({
  content,
  prompt,
  personaName: initialName,
  personaId: initialId,
  knowledgeCardIds: initialIds,
  personas,
  knowledgeCards: initialCards,
  browserContent,
  activeTab,
}: {
  content: string;
  prompt: string;
  personaName: string;
  personaId: string;
  knowledgeCardIds: string[];
  personas: Persona[];
  knowledgeCards: KnowledgeCard[];
  browserContent: string;
  activeTab: string;
}) {
  const { push } = useNavigation();
  const [{ personaId, knowledgeCards, knowledgeCardIds }, setVoice] = useState({
    personaId: initialId,
    knowledgeCards: initialCards,
    knowledgeCardIds: initialIds,
  });
  const personaName = personas.find((p) => p.personaId === personaId)?.name ?? initialName;
  const [editableContent, setEditableContent] = useState(content);
  const [isRegenerating, setIsRegenerating] = useState(false);

  const handleCopyAndClose = useCallback(async () => {
    await Clipboard.copy(editableContent);
    await showHUD("✅ Copied to Clipboard");
    await closeMainWindow();
    await popToRoot();
  }, [editableContent]);

  const handleRegenerateWithPrompt = useCallback(
    async (
      regeneratePrompt: string,
      selectedPersonaId?: string,
      selectedKnowledgeCardIds?: string[],
    ): Promise<string> => {
      try {
        setIsRegenerating(true);

        // Show toast message when regeneration starts
        await showToast({
          style: Toast.Style.Animated,
          title: "Regenerating text...",
          message: "Please wait while we create your content",
        });

        // Use provided persona and knowledge cards, or fall back to the original ones
        const personaToUse = selectedPersonaId || personaId;
        const knowledgeCardsToUse = selectedKnowledgeCardIds || knowledgeCardIds;

        // Check if the persona being used is built-in
        const personaForRegeneration = personas.find((p) => p.personaId === personaToUse);
        const isBuiltInForRegeneration = personaForRegeneration?.isBuiltIn || false;

        // Build query request using the current content as context and browser content
        const request: QueryRequest = {
          personaId: personaToUse,
          prompt: regeneratePrompt,
          // Don't include knowledge cards for built-in personas
          knowledgeCardIds:
            !isBuiltInForRegeneration && knowledgeCardsToUse.length > 0 ? knowledgeCardsToUse : undefined,
          document: editableContent, // Include the current draft in the textarea
          context: `Browser tab context:\nSource: ${activeTab}\n\nContent:\n${browserContent}`,
        };

        const response = await api.generateText(request);

        // Show success toast when regeneration completes
        await showToast({
          style: Toast.Style.Success,
          title: "Text regenerated successfully!",
          message: "Your content has been updated",
        });

        // Update the content with the new generated text
        setEditableContent(response.content);
        return response.content;
      } catch (error) {
        await showToast(failureToast(error, "Regeneration Failed"));
        throw error; // Re-throw so the calling function can handle it
      } finally {
        setIsRegenerating(false);
      }
    },
    [personaId, knowledgeCardIds, editableContent, browserContent, activeTab],
  );

  const handleMakeShorter = useCallback(async () => {
    await handleRegenerateWithPrompt(
      "Rewrite this content to be shorter and more concise while maintaining the key message.",
    );
  }, [handleRegenerateWithPrompt]);

  const handleMakeLonger = useCallback(async () => {
    await handleRegenerateWithPrompt(
      "Expand this content with more detail, context, and elaboration while maintaining the same tone and style.",
    );
  }, [handleRegenerateWithPrompt]);

  const handleRewrite = useCallback(async () => {
    await handleRegenerateWithPrompt(
      "Rewrite this content in a different way while keeping the same meaning and improving the flow.",
    );
  }, [handleRegenerateWithPrompt]);

  const handleImproveClarity = useCallback(async () => {
    await handleRegenerateWithPrompt(
      "Improve the clarity and readability of this content. Make it easier to understand while maintaining the same meaning.",
    );
  }, [handleRegenerateWithPrompt]);

  const handleCustomPrompt = useCallback(async () => {
    // Navigate to a custom prompt form
    push(
      <CustomPromptForm
        onPromptSubmit={handleRegenerateWithPrompt}
        currentContent={editableContent}
        personaId={personaId}
        knowledgeCardIds={knowledgeCardIds}
        personas={personas}
        knowledgeCards={knowledgeCards}
        onSuccess={(newContent, voice) => {
          setVoice(voice);
          setEditableContent(newContent);
        }}
      />,
    );
  }, [
    push,
    handleRegenerateWithPrompt,
    editableContent,
    personaName,
    personaId,
    knowledgeCardIds,
    personas,
    knowledgeCards,
  ]);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action
            title="Copy and Close"
            onAction={handleCopyAndClose}
            icon="✅"
            shortcut={primaryShortcut("return", "shift")}
          />
          <Action
            title="Copy to Clipboard"
            onAction={() => Clipboard.copy(editableContent)}
            icon="📋"
            shortcut={primaryShortcut("c")}
          />
          <Action
            title="Copy Original"
            onAction={() => Clipboard.copy(content)}
            icon="📄"
            shortcut={primaryShortcut("c", "shift")}
          />

          <ActionPanel.Section title="Regenerate Content">
            <Action title="Rewrite" onAction={handleRewrite} icon="🔄" shortcut={primaryShortcut("1")} />
            <Action title="Custom Prompt" onAction={handleCustomPrompt} icon="💬" shortcut={primaryShortcut("2")} />
            <Action title="Make Shorter" onAction={handleMakeShorter} icon="✂️" shortcut={primaryShortcut("3")} />
            <Action title="Make Longer" onAction={handleMakeLonger} icon="➕" shortcut={primaryShortcut("4")} />

            <Action title="Improve Clarity" onAction={handleImproveClarity} icon="👁️" shortcut={primaryShortcut("5")} />
          </ActionPanel.Section>
        </ActionPanel>
      }
      isLoading={isRegenerating}
    >
      <Form.Description title="Generated Text" text={`Persona: ${personaName} | Prompt: ${prompt}`} />

      <Form.TextArea
        id="content"
        title="Content (Editable)"
        placeholder="Generated content will appear here..."
        value={editableContent}
        onChange={setEditableContent}
        info="You can edit this text before copying it, or use the regenerate actions below"
      />
    </Form>
  );
}

function CustomPromptForm({
  onPromptSubmit,
  currentContent,
  personaId,
  knowledgeCardIds,
  personas,
  knowledgeCards,
  onSuccess,
}: {
  onPromptSubmit: (prompt: string, selectedPersonaId: string, selectedKnowledgeCardIds: string[]) => Promise<string>;
  currentContent: string;
  personaId: string;
  knowledgeCardIds: string[];
  personas: Persona[];
  knowledgeCards: KnowledgeCard[];
  onSuccess: (
    newContent: string,
    voice: { personaId: string; knowledgeCardIds: string[]; knowledgeCards: KnowledgeCard[] },
  ) => void;
}) {
  const { pop } = useNavigation();
  const [customPrompt, setCustomPrompt] = useState("");
  const {
    personaId: selectedPersonaId,
    ids: selectedKnowledgeCardIds,
    cards,
    change: setSelectedPersonaId,
    select: setSelectedKnowledgeCardIds,
    snapshot,
    loading,
    failed,
  } = usePersonaCards(personas, { personaId, cards: knowledgeCards, ids: knowledgeCardIds });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (failed) {
      await setSelectedPersonaId(selectedPersonaId);
      return;
    }
    const active = snapshot(selectedPersonaId);
    if (!active) {
      await showToast({ style: Toast.Style.Failure, title: "Wait for the selected persona to load" });
      return;
    }
    if (!customPrompt.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Validation Error",
        message: "Please enter a custom prompt",
      });
      return;
    }

    try {
      setIsSubmitting(true);
      const newContent = await onPromptSubmit(customPrompt.trim(), selectedPersonaId, active.ids);
      onSuccess(newContent, {
        personaId: selectedPersonaId,
        knowledgeCards: cards,
        knowledgeCardIds: active.ids,
      });
      pop(); // Go back to the GeneratedTextDetail view
    } catch (error) {
      await showToast(failureToast(error, "Custom Prompt Failed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={failed ? "Retry Loading Knowledge Cards" : "Apply Custom Prompt"}
            onSubmit={handleSubmit}
            icon="✨"
          />
        </ActionPanel>
      }
      isLoading={isSubmitting || loading}
    >
      <Form.TextArea
        id="customPrompt"
        title="What do you want to change?"
        placeholder="e.g., Make this more formal and professional, Add a conclusion section, Rewrite in a more casual tone..."
        info="Describe how you want to modify the current content"
        value={customPrompt}
        onChange={setCustomPrompt}
      />

      <Form.Dropdown
        id="personaId"
        title="Persona"
        value={selectedPersonaId}
        onChange={setSelectedPersonaId}
        info="Select the writing persona to use for regeneration"
      >
        {(personas || []).map((persona, index) => (
          <Form.Dropdown.Item
            key={persona.personaId || `persona-${index}`}
            value={persona.personaId}
            title={persona.name}
            icon={getPersonaIcon(persona)}
          />
        ))}
      </Form.Dropdown>

      {failed && <Form.Description text="Could not load Knowledge Cards. Press Return to retry." />}
      <Form.TagPicker
        key={selectedPersonaId}
        id="knowledgeCardIds"
        title="Knowledge"
        value={selectedKnowledgeCardIds}
        onChange={setSelectedKnowledgeCardIds}
        info="Knowledge cards to apply"
      >
        {cards.map((knowledgeCard, index) => (
          <Form.TagPicker.Item
            key={knowledgeCard.knowledgeCardId || `knowledgeCard-${index}`}
            value={knowledgeCard.knowledgeCardId}
            title={knowledgeCard.name}
          />
        ))}
      </Form.TagPicker>

      <Form.TextArea
        id="currentContent"
        title="Current Content (Read-only)"
        value={currentContent}
        info="Full content that will be modified (scrollable)"
        onChange={() => {}} // Prevent changes by providing empty handler
      />
    </Form>
  );
}

function Command() {
  return (
    <ErrorBoundary fallbackTitle="Browser Generation Error">
      <GenerateFromBrowserForm />
    </ErrorBoundary>
  );
}

export default withAuthentication(Command);
