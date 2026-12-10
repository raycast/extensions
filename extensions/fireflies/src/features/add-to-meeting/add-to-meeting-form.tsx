import { Action, ActionPanel, Clipboard, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { addFredToLiveMeeting } from "@/entities/meeting/api";
import { extractMeetingUrlFromText, isValidMeetingUrl } from "@/shared/lib/links";

export function AddToMeetingForm() {
  const [meetingLink, setMeetingLink] = useState("");
  const [meetingLinkError, setMeetingLinkError] = useState<string | undefined>();
  const [title, setTitle] = useState("");
  const [meetingPassword, setMeetingPassword] = useState("");
  const [duration, setDuration] = useState("60");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function readClipboardUrl() {
      const text = await Clipboard.readText();
      if (!text || cancelled) return;
      const detected = extractMeetingUrlFromText(text);
      if (detected) {
        setMeetingLink(detected);
      }
    }
    void readClipboardUrl();
    return () => {
      cancelled = true;
    };
  }, []);

  function validateUrl(value: string): boolean {
    if (!value.trim()) {
      setMeetingLinkError("Meeting URL is required");
      return false;
    }
    if (!isValidMeetingUrl(value)) {
      setMeetingLinkError("Must be a valid https:// meeting URL");
      return false;
    }
    setMeetingLinkError(undefined);
    return true;
  }

  async function handleSubmit() {
    if (!validateUrl(meetingLink)) return;

    const parsedDuration = Number.parseInt(duration, 10);
    const validDuration =
      !Number.isNaN(parsedDuration) && parsedDuration >= 15 && parsedDuration <= 120 ? parsedDuration : undefined;

    setIsSubmitting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Inviting Fred to meeting..." });
    try {
      const result = await addFredToLiveMeeting({
        meetingLink,
        title: title || undefined,
        meetingPassword: meetingPassword || undefined,
        duration: validDuration,
      });

      if (result.success) {
        toast.style = Toast.Style.Success;
        toast.title = "Fred is joining the meeting";
        await popToRoot();
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Fireflies could not join this meeting";
      }
    } catch (error) {
      await showFailureToast(error, { title: "Failed to invite Fred" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Fred to Meeting" icon={Icon.AddPerson} onSubmit={() => void handleSubmit()} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="meetingLink"
        title="Meeting URL"
        placeholder="https://meet.google.com/abc-defg-hij"
        value={meetingLink}
        error={meetingLinkError}
        onChange={(value) => {
          setMeetingLink(value);
          if (meetingLinkError) validateUrl(value);
        }}
        onBlur={(event) => validateUrl(event.target.value ?? "")}
      />
      <Form.TextField
        id="title"
        title="Meeting Title"
        placeholder="Optional custom title"
        value={title}
        onChange={setTitle}
      />
      <Form.PasswordField
        id="meetingPassword"
        title="Meeting Password"
        placeholder="Optional passcode"
        value={meetingPassword}
        onChange={setMeetingPassword}
      />
      <Form.Dropdown id="duration" title="Max Duration" value={duration} onChange={setDuration}>
        <Form.Dropdown.Item value="30" title="30 minutes" />
        <Form.Dropdown.Item value="60" title="60 minutes" />
        <Form.Dropdown.Item value="90" title="90 minutes" />
        <Form.Dropdown.Item value="120" title="120 minutes" />
      </Form.Dropdown>
    </Form>
  );
}
