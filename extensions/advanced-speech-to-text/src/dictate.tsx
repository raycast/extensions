import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  LaunchType,
  List,
  Toast,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
  popToRoot,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { useAudioRecorder } from "./hooks/useAudioRecorder";
import { FormatMode, TranscriptionState } from "./types";
import { copyAndPaste, copyToClipboard, formatTranscriptionText } from "./utils/clipboard";
import { getErrorMessage, showErrorToast } from "./utils/errors";
import { formatTextWithChatGPT } from "./utils/formatters";
import { transcribeAudio } from "./utils/openai";
import { formatDuration } from "./utils/time";

export default function Dictate() {
  const preferences = getPreferenceValues<Preferences>();
  const {
    isRecording,
    recordingDuration,
    recordingPath,
    error: recorderError,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useAudioRecorder();

  const [transcriptionState, setTranscriptionState] = useState<TranscriptionState>("idle");
  const [transcription, setTranscription] = useState<string>("");
  const [formattedText, setFormattedText] = useState<string>("");
  const [currentFormat, setCurrentFormat] = useState<FormatMode>("original");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [searchText, setSearchText] = useState<string>("");
  const isCancelledRef = useRef(false);

  useEffect(() => {
    if (recorderError && !isCancelledRef.current) {
      setTranscriptionState("error");
      setErrorMessage(recorderError);
    }
  }, [recorderError]);

  useEffect(() => {
    let unmounted = false;

    const autoStart = async () => {
      if (!preferences.openaiApiKey?.trim()) {
        setTranscriptionState("error");
        setErrorMessage(
          "OpenAI API key is required for Dictate. Add it in Extension Preferences, or run Toggle Live Glass Dictate with a Google Gemini API key.",
        );
        return;
      }

      try {
        isCancelledRef.current = false;
        setTranscriptionState("recording");
        await startRecording();
        if (unmounted || isCancelledRef.current) {
          return;
        }
        await showToast({
          style: Toast.Style.Success,
          title: "Recording Started",
          message: "Speak now. Press Enter to stop and transcribe.",
        });
      } catch (err) {
        if (unmounted || isCancelledRef.current) {
          return;
        }
        setTranscriptionState("error");
        const errorMsg = getErrorMessage(err);
        setErrorMessage(errorMsg);
        await showErrorToast("Error starting recording", err);
      }
    };

    autoStart();
    return () => {
      unmounted = true;
    };
  }, []);

  useEffect(() => {
    const autoTranscribe = async () => {
      if (isCancelledRef.current) {
        return;
      }
      if (!isRecording && recordingPath && transcriptionState === "recording") {
        setTranscriptionState("transcribing");

        try {
          await showToast({
            style: Toast.Style.Animated,
            title: "Transcribing...",
            message: "Processing with " + (preferences.model || "gpt-4o-transcribe"),
          });

          const result = await transcribeAudio(recordingPath);
          const formattedResult = formatTranscriptionText(result);
          setTranscription(formattedResult);

          if (currentFormat !== "original") {
            setTranscriptionState("formatting");
            try {
              const formatted = await formatTextWithChatGPT(formattedResult, currentFormat);
              setFormattedText(formatted);
              await showToast({
                style: Toast.Style.Success,
                title: "Transcribed and Formatted",
                message: `Ready as ${currentFormat}`,
              });
            } catch (formatErr) {
              setFormattedText(formattedResult);
              await showErrorToast("Formatting Error", formatErr);
            }
          } else {
            setFormattedText(formattedResult);
            await showToast({
              style: Toast.Style.Success,
              title: "Done",
            });

            try {
              await copyAndPaste(formattedResult);
              await popToRoot();
              return;
            } catch (pasteErr) {
              await showFailureToast(pasteErr, {
                title: "Could not insert text. Text is still available for manual copy/paste.",
              });
              setTranscriptionState("completed");
              setFormattedText(formattedResult);
            }
          }

          setTranscriptionState("completed");
        } catch (err) {
          setTranscriptionState("error");
          const errorMsg = getErrorMessage(err);
          setErrorMessage(errorMsg);
          await showErrorToast("Transcription Error", err);
        }
      }
    };

    autoTranscribe();
  }, [isRecording, recordingPath, transcriptionState, currentFormat, preferences.model]);

  const handleStopAndTranscribe = async () => {
    if (isRecording) {
      await stopRecording();
    }
  };

  const handleStopAndTranscribeWithFormat = async (mode?: FormatMode) => {
    if (isRecording) {
      if (mode) {
        setCurrentFormat(mode);
      }
      await stopRecording();
    }
  };

  const handleFormatText = async (mode: FormatMode) => {
    if (!transcription) return;

    if (mode === "original") {
      setFormattedText(transcription);
      setCurrentFormat("original");
      return;
    }

    setTranscriptionState("formatting");
    setCurrentFormat(mode);

    try {
      await showToast({
        style: Toast.Style.Animated,
        title: "Formatting...",
        message: `Adapting for ${mode}...`,
      });

      const formatted = await formatTextWithChatGPT(transcription, mode);
      setFormattedText(formatted);
      setTranscriptionState("completed");

      await showToast({
        style: Toast.Style.Success,
        title: "Text Formatted",
        message: `Ready to use as ${mode}`,
      });
    } catch (err) {
      setTranscriptionState("completed");
      await showErrorToast("Formatting Error", err);
    }
  };

  const handlePasteToSelectedField = async () => {
    if (formattedText) {
      try {
        await copyAndPaste(formattedText);
        await popToRoot();
      } catch (err) {
        await showFailureToast(err, { title: "Could not insert text" });
      }
    }
  };

  const handleCopyAgain = async () => {
    if (formattedText) {
      await copyToClipboard(formattedText, "Copied to clipboard");
    }
  };

  const handleCancelRecording = async () => {
    isCancelledRef.current = true;
    setTranscriptionState("idle");
    await cancelRecording();
    await popToRoot();
  };

  const handleNewRecording = async () => {
    if (!preferences.openaiApiKey?.trim()) {
      openExtensionPreferences();
      return;
    }
    isCancelledRef.current = false;
    setTranscriptionState("recording");
    setTranscription("");
    setFormattedText("");
    setCurrentFormat("original");
    setErrorMessage("");
    try {
      await startRecording();
    } catch (err) {
      setTranscriptionState("error");
      setErrorMessage(getErrorMessage(err));
      await showErrorToast("Error starting recording", err);
    }
  };

  const handleLaunchLiveGlassDictate = async () => {
    try {
      await launchCommand({ name: "toggle-dictate", type: LaunchType.UserInitiated });
    } catch (err) {
      await showFailureToast(err, { title: "Could not start Toggle Live Glass Dictate" });
    }
  };

  const getSearchPlaceholder = (): string => {
    if (transcriptionState === "recording") {
      return `Recording ${formatDuration(recordingDuration)}`;
    }
    if (transcriptionState === "transcribing") {
      return "Transcribing...";
    }
    if (transcriptionState === "formatting") {
      return "Formatting...";
    }
    return "Type to search options...";
  };

  const formatModes = [
    {
      id: "slack",
      title: "Slack Message",
      subtitle: "Format for Slack communication",
      icon: Icon.Message,
      description: "Optimized for Slack messages with proper formatting",
      keywords: ["slack", "chat", "message", "communication", "team"],
    },
    {
      id: "email",
      title: "Email Format",
      subtitle: "Email formatting",
      icon: Icon.Envelope,
      description: "Structured for email communication",
      keywords: ["email", "mail", "professional", "business", "formal"],
    },
    {
      id: "report",
      title: "Report Format",
      subtitle: "Detailed report structure",
      icon: Icon.Document,
      description: "Formatted as a structured report or document",
      keywords: ["report", "document", "formal", "structure", "detailed"],
    },
  ];

  if (transcriptionState === "completed") {
    return (
      <Detail
        markdown={formattedText}
        actions={
          <ActionPanel>
            <Action title="Paste to Selected Field" onAction={handlePasteToSelectedField} icon={Icon.Pencil} />
            <Action title="Copy to Clipboard" onAction={handleCopyAgain} icon={Icon.Clipboard} />
            <Action title="Format as Email" onAction={() => handleFormatText("email")} icon={Icon.Envelope} />
            <Action title="Format for Slack" onAction={() => handleFormatText("slack")} icon={Icon.Message} />
            <Action title="Format as Report" onAction={() => handleFormatText("report")} icon={Icon.Document} />
            <Action title="Use Original" onAction={() => handleFormatText("original")} icon={Icon.Pencil} />
            <Action title="New Recording" onAction={handleNewRecording} icon={Icon.Microphone} />
          </ActionPanel>
        }
      />
    );
  }

  if (transcriptionState === "error") {
    return (
      <List searchBarPlaceholder="Dictation setup or retry options...">
        <List.Item
          title="OpenAI Dictation Error"
          icon={Icon.XMarkCircle}
          subtitle={errorMessage}
          actions={
            <ActionPanel>
              <Action title="Try Again" onAction={handleNewRecording} icon={Icon.ArrowClockwise} />
              <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
              <Action
                title="Start Live Glass Dictate (Gemini)"
                onAction={handleLaunchLiveGlassDictate}
                icon={Icon.Microphone}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={
        transcriptionState === "idle" || transcriptionState === "transcribing" || transcriptionState === "formatting"
      }
      searchBarPlaceholder={getSearchPlaceholder()}
      filtering={transcriptionState === "recording"}
      searchText={transcriptionState === "recording" ? searchText : ""}
      onSearchTextChange={(text) => {
        if (transcriptionState === "recording") {
          setSearchText(text);
        }
      }}
    >
      {transcriptionState === "recording" ? (
        <>
          <List.Item
            icon={Icon.Stop}
            title="Stop Recording"
            subtitle="Stop and transcribe with original format"
            keywords={["stop", "original", "transcribe", "finish"]}
            accessories={[{ text: "Press Enter" }]}
            actions={
              <ActionPanel>
                <Action title="Stop and Transcribe" onAction={handleStopAndTranscribe} icon={Icon.Stop} />
                <Action
                  title="Cancel Recording"
                  onAction={handleCancelRecording}
                  icon={Icon.XMarkCircle}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                />
              </ActionPanel>
            }
          />
          {formatModes.map((mode) => (
            <List.Item
              key={mode.id}
              icon={mode.icon}
              title={mode.title}
              subtitle={mode.subtitle}
              keywords={mode.keywords}
              accessories={[{ text: "Press Enter" }]}
              actions={
                <ActionPanel>
                  <Action
                    title={`Stop & Format as ${mode.title}`}
                    onAction={() => handleStopAndTranscribeWithFormat(mode.id as FormatMode)}
                    icon={mode.icon}
                  />
                  <Action
                    title="Cancel Recording"
                    onAction={handleCancelRecording}
                    icon={Icon.XMarkCircle}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </>
      ) : (
        <List.EmptyView
          icon={Icon.Clock}
          title="Processing..."
          description="Please wait while we process your recording"
        />
      )}
    </List>
  );
}
