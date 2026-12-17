import { Action, ActionPanel, Clipboard, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useEffect, useState } from "react";
import { addFredToLiveMeeting } from "@/entities/meeting/api";
import { extractMeetingUrlFromText, isValidMeetingUrl } from "@/shared/lib/links";

interface AddToMeetingValues {
  meetingLink: string;
  title: string;
  meetingPassword: string;
  duration: string;
}

export function AddToMeetingForm() {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { handleSubmit, itemProps, setValue } = useForm<AddToMeetingValues>({
    initialValues: {
      meetingLink: "",
      title: "",
      meetingPassword: "",
      duration: "60",
    },
    validation: {
      meetingLink: (value) => {
        if (!value?.trim()) {
          return "Meeting URL is required";
        }
        if (!isValidMeetingUrl(value)) {
          return "Must be a valid https:// meeting URL";
        }
      },
    },
    async onSubmit(values) {
      const parsedDuration = Number.parseInt(values.duration, 10);
      const validDuration =
        !Number.isNaN(parsedDuration) && parsedDuration >= 15 && parsedDuration <= 120 ? parsedDuration : undefined;

      setIsSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Inviting Fred to meeting..." });
      try {
        const result = await addFredToLiveMeeting({
          meetingLink: values.meetingLink,
          title: values.title || undefined,
          meetingPassword: values.meetingPassword || undefined,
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
    },
  });

  useEffect(() => {
    let cancelled = false;
    async function readClipboardUrl() {
      const text = await Clipboard.readText();
      if (!text || cancelled) return;
      const detected = extractMeetingUrlFromText(text);
      if (detected) {
        setValue("meetingLink", detected);
      }
    }
    void readClipboardUrl();
    return () => {
      cancelled = true;
    };
  }, [setValue]);

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Fred to Meeting" icon={Icon.AddPerson} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Meeting URL"
        placeholder="https://meet.google.com/abc-defg-hij"
        {...itemProps.meetingLink}
      />
      <Form.TextField title="Meeting Title" placeholder="Optional custom title" {...itemProps.title} />
      <Form.PasswordField title="Meeting Password" placeholder="Optional passcode" {...itemProps.meetingPassword} />
      <Form.Dropdown title="Max Duration" {...itemProps.duration}>
        <Form.Dropdown.Item value="30" title="30 minutes" />
        <Form.Dropdown.Item value="60" title="60 minutes" />
        <Form.Dropdown.Item value="90" title="90 minutes" />
        <Form.Dropdown.Item value="120" title="120 minutes" />
      </Form.Dropdown>
    </Form>
  );
}
