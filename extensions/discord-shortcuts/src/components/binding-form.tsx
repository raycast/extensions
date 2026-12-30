import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Clipboard, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import {
  Binding,
  DiscordTargetKind,
  nicknameMaxLength,
  normalizeNickname,
  normalizeNote,
  normalizeTag,
  noteMaxLength,
  tagMaxLength,
  upsertBinding,
} from "../bindings";
import { detectExplicitTarget, isValidSnowflake, normalizeTarget, targetHint, targetWebUrl } from "../discord";

type BindingFormValues = {
  nickname: string;
  target: string;
  note: string;
  tag: string;
};

function fieldTitleForKind(kind: DiscordTargetKind): string {
  switch (kind) {
    case "dm":
      return "DM Link or ID";
    case "channel":
      return "Channel Link or IDs";
    case "user":
      return "User Link or ID";
    case "server":
      return "Server Link or ID";
    case "invite":
      return "Invite Link or Code";
  }
}

function fieldPlaceholderForKind(kind: DiscordTargetKind): string {
  switch (kind) {
    case "dm":
      return "discord.com/channels/@me/… or ID";
    case "channel":
      return "discord.com/channels/… or server/channel";
    case "user":
      return "discord.com/users/… or User ID";
    case "server":
      return "discord.com/channels/<server> or Server ID";
    case "invite":
      return "discord.gg/… or invite code";
  }
}

function initialTargetValue(kind: DiscordTargetKind, target: string): string {
  if (kind === "dm" || kind === "channel" || kind === "invite") {
    return targetWebUrl(kind, target);
  }
  return target;
}

export function BindingForm({
  mode,
  initial,
  seed,
  defaultKind = "dm",
  isRoot = false,
  onSave,
  onComplete,
}: {
  mode: "add" | "edit";
  initial?: Binding;
  seed?: {
    nickname?: string;
    kind?: DiscordTargetKind;
    target?: string;
    note?: string;
    tag?: string;
  };
  defaultKind?: DiscordTargetKind;
  isRoot?: boolean;
  onSave: () => Promise<unknown>;
  onComplete?: () => Promise<unknown> | void;
}) {
  const { pop } = useNavigation();
  const startingKind = initial?.kind ?? seed?.kind ?? defaultKind;
  const [activeKind, setActiveKind] = useState<DiscordTargetKind>(startingKind);
  const userEditedTargetRef = useRef(false);
  const startingTarget = initial
    ? initialTargetValue(initial.kind, initial.target)
    : seed?.target
      ? initialTargetValue(seed.kind ?? defaultKind, seed.target)
      : "";

  const { handleSubmit, itemProps, setValidationError, setValue } = useForm<BindingFormValues>({
    initialValues: {
      nickname: initial?.nickname ?? seed?.nickname ?? "",
      target: startingTarget,
      note: initial?.note ?? seed?.note ?? "",
      tag: initial?.tag ?? seed?.tag ?? "",
    },
    validation: {
      nickname: (value) =>
        normalizeNickname(value)
          ? undefined
          : `Use 1–${nicknameMaxLength} characters: letters, numbers, spaces, . _ : -`,
      target: (value) => (normalizeTarget(activeKind, value) ? undefined : targetHint(activeKind)),
      note: (value) =>
        !value?.trim() || normalizeNote(value) ? undefined : `Keep notes to ${noteMaxLength} characters or fewer.`,
      tag: (value) =>
        !value?.trim() || normalizeTag(value) ? undefined : `Keep tags to ${tagMaxLength} characters or fewer.`,
    },
    async onSubmit(formValues) {
      let saved: Binding;
      try {
        saved = await upsertBinding({
          nickname: formValues.nickname,
          kind: activeKind,
          target: formValues.target,
          note: formValues.note,
          tag: formValues.tag,
          previousNickname: mode === "edit" ? initial?.nickname : undefined,
          pinned: initial?.pinned,
        });
      } catch (caught) {
        await showFailureToast(caught, {
          title: mode === "add" ? "Could Not Save Nickname" : "Could Not Update Nickname",
        });
        await Promise.resolve(onSave()).catch(() => undefined);
        return false;
      }

      await showToast({
        style: Toast.Style.Success,
        title: mode === "add" ? "Saved Nickname" : "Updated Nickname",
        message: saved.nickname,
      });
      await onSave();
      if (onComplete) {
        await onComplete();
      } else {
        pop();
      }
    },
  });

  useEffect(() => {
    if (mode !== "add" || seed?.target) return;
    let cancelled = false;

    void Clipboard.readText()
      .then((text) => {
        if (cancelled || userEditedTargetRef.current || !text) return;
        const trimmed = text.trim();
        const detected = detectExplicitTarget(trimmed);
        if (detected) {
          setActiveKind(detected.kind);
          setValue("target", targetWebUrl(detected.kind, detected.target));
          setValidationError("target", undefined);
        } else if (isValidSnowflake(trimmed)) {
          setValue("target", trimmed);
          setValidationError("target", undefined);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [mode, seed?.target, setValidationError, setValue]);

  return (
    <Form
      navigationTitle={isRoot ? undefined : mode === "add" ? "Add Nickname" : "Edit Nickname"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={mode === "add" ? "Save Nickname" : "Update Nickname"}
            icon={mode === "add" ? Icon.Plus : Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Nickname"
        placeholder="squad, design, general…"
        info="Enter this nickname in Open Discord Chat."
        {...itemProps.nickname}
      />
      <Form.Dropdown
        id="kind"
        title="Type"
        value={activeKind}
        onChange={(nextValue) => {
          setActiveKind(nextValue as DiscordTargetKind);
          setValidationError("target", undefined);
        }}
      >
        <Form.Dropdown.Item value="dm" title="DM / Group Chat" />
        <Form.Dropdown.Item value="channel" title="Server Channel" />
        <Form.Dropdown.Item value="user" title="User" />
        <Form.Dropdown.Item value="server" title="Server" />
        <Form.Dropdown.Item value="invite" title="Invite" />
      </Form.Dropdown>
      <Form.TextField
        {...itemProps.target}
        title={fieldTitleForKind(activeKind)}
        placeholder={fieldPlaceholderForKind(activeKind)}
        info={targetHint(activeKind)}
        onChange={(nextValue) => {
          userEditedTargetRef.current = true;
          itemProps.target.onChange?.(nextValue);
          const detected = detectExplicitTarget(nextValue);
          if (detected && detected.kind !== activeKind) {
            setActiveKind(detected.kind);
            setValidationError("target", undefined);
          }
        }}
      />
      <Form.TextField
        title="Note"
        placeholder="Optional label, e.g. Acme Server · #design"
        info={`Shown as the subtitle instead of raw IDs. Max ${noteMaxLength} characters.`}
        {...itemProps.note}
      />
      <Form.TextField
        title="Tag"
        placeholder="Optional tag, e.g. Work, Friends"
        info={`Searchable label. Max ${tagMaxLength} characters.`}
        {...itemProps.tag}
      />
      <Form.Description text="Stored locally in Raycast. Opens via discord:// in the desktop app or discord.com in your chosen browser, depending on extension preferences." />
    </Form>
  );
}
