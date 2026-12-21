import { useInitialLoad } from "./utils/use-initial-load";
import { signOut } from "./auth";
import { withAuthentication } from "./components/AuthenticationGate";
import {
  Action,
  ActionPanel,
  Detail,
  Form,
  showToast,
  Toast,
  openExtensionPreferences,
  showHUD,
  closeMainWindow,
} from "@raycast/api";
import { primaryShortcut } from "./utils/shortcuts";
import { useCallback, useState } from "react";
import { api } from "./api";
import { Persona, TextUploadRequest, FILE_SOURCE_RAYCAST } from "./types";
import { getLastPersona, getLastInputType, saveLastPersona, saveLastInputType } from "./preferences";
import { readTrainingFile } from "./utils/training-file";
import { isPersonaTrained } from "./utils/training-status";

interface TrainingFormValues {
  personaId: string;
  inputType: "text" | "file";
  filename?: string;
  content?: string;
  file?: string[];
}

export function TrainingForm({ sample }: { sample?: string }) {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [defaultPersona, setDefaultPersona] = useState<string>("");
  const [inputType, setInputType] = useState<"text" | "file">("text");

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
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Sign out failed",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      setIsLoading(true);
      const [personasData, lastPersona, lastInputType] = await Promise.all([
        api.getPersonas(),
        getLastPersona("train"),
        getLastInputType(),
      ]);

      setPersonas(personasData);

      // Set default persona
      if (lastPersona && personasData.some((p) => p.personaId === lastPersona)) {
        setDefaultPersona(lastPersona);
      } else if (personasData.length > 0) {
        setDefaultPersona(personasData[0].personaId);
      }

      // Set default input type
      if (sample === undefined && lastInputType) {
        setInputType(lastInputType);
      }
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to load personas",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [sample]);

  useInitialLoad(loadData);

  const handleSubmit = useCallback(
    async (values: TrainingFormValues) => {
      if (!values.personaId) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Validation Error",
          message: "Please select a persona",
        });
        return;
      }

      if (values.inputType === "text") {
        if (!values.filename?.trim() || !values.content?.trim()) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Validation Error",
            message: "Filename and content are required for text input",
          });
          return;
        }
      } else {
        if (!values.file || values.file.length === 0) {
          await showToast({
            style: Toast.Style.Failure,
            title: "Validation Error",
            message: "Please select a file",
          });
          return;
        }
      }

      try {
        setIsSubmitting(true);

        // Save preferences
        await saveLastPersona("train", values.personaId);
        await saveLastInputType(values.inputType);

        let uploadResponse;

        if (values.inputType === "text") {
          // Upload text content
          const textRequest: TextUploadRequest = {
            content: values.content!,
            filename: values.filename!.endsWith(".txt") ? values.filename! : `${values.filename!}.txt`,
            source: FILE_SOURCE_RAYCAST,
          };
          uploadResponse = await api.uploadText(textRequest);
        } else {
          // Handle file upload
          const filePath = values.file![0];

          uploadResponse = await api.uploadFile(await readTrainingFile(filePath));
        }

        // Associate with persona
        await api.associateFilesWithPersona(values.personaId, {
          fileIds: [uploadResponse.fileId],
        });

        const personaName = personas.find((p) => p.personaId === values.personaId)?.name || "Unknown";

        // Close the window and show HUD on success
        await closeMainWindow();
        await showHUD(`✅ Training content uploaded to ${personaName}`);
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Upload Failed",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [personas],
  );

  if (isLoading) {
    return <Detail isLoading={true} markdown="Loading personas..." />;
  }

  if (personas.length === 0) {
    return (
      <Detail
        markdown="# No Personas Found

You need to create at least one persona in ToneClone before you can upload training content.

Visit [ToneClone](https://app.toneclone.ai) to create your first persona."
      />
    );
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Upload Training Content" onSubmit={handleSubmit} icon="📚" />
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
      isLoading={isSubmitting}
    >
      <Form.Dropdown
        id="personaId"
        title="Persona"
        defaultValue={defaultPersona}
        info="Select the persona to train with this content"
      >
        {personas.map((persona) => (
          <Form.Dropdown.Item
            key={persona.personaId}
            value={persona.personaId}
            title={persona.name}
            icon={isPersonaTrained(persona) ? "✅" : "⏳"}
          />
        ))}
      </Form.Dropdown>

      {sample !== undefined && (
        <Form.Description text="Review your sample and remove anything private before uploading." />
      )}
      <Form.Dropdown
        id="inputType"
        title="Input Type"
        value={inputType}
        onChange={(value) => setInputType(value as "text" | "file")}
        info="Choose whether to upload text content or a file"
      >
        <Form.Dropdown.Item value="text" title="Text Content" icon="📝" />
        <Form.Dropdown.Item value="file" title="File Upload" icon="📄" />
      </Form.Dropdown>

      {inputType === "text" && (
        <>
          <Form.TextField
            id="filename"
            title="Filename"
            defaultValue={sample === undefined ? undefined : "Writing sample " + new Date().toISOString().slice(0, 10)}
            placeholder="training-content"
            info="Name for the uploaded content (without extension)"
          />

          <Form.TextArea
            id="content"
            title="Content"
            defaultValue={sample}
            placeholder="Enter the text content you want to use for training your persona..."
            info="The text that will be used to train your writing style"
          />
        </>
      )}

      {inputType === "file" && (
        <Form.FilePicker
          id="file"
          title="Training File"
          allowMultipleSelection={false}
          canChooseDirectories={false}
          info="Select a file to upload for training (supports .txt, .doc, .docx, .pdf, .md, .markdown; up to 10 MB)"
        />
      )}
    </Form>
  );
}

function Command() {
  return <TrainingForm />;
}

export default withAuthentication(Command);
