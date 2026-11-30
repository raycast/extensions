import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { clonePasswordConfig } from "./lib/clone-config";
import { createDefaultConfig, toDraft } from "./lib/defaults";
import { memorableSeparatorError } from "./lib/memorable";
import { toggleRandomCategory } from "./lib/policy";
import { profileFromActiveMode, type PasswordProfile } from "./lib/profiles";
import { type PasswordDraft } from "./lib/types";
import { fieldError, validateDraft } from "./lib/validate";

const SEPARATORS: ReadonlyArray<{ value: string; title: string }> = [
  { value: ".", title: "Period (.)" },
  { value: "_", title: "Underscore (_)" },
  { value: " ", title: "Space ( )" },
  { value: ",", title: "Comma (,)" },
  { value: ":", title: "Colon (:)" },
  { value: "/", title: "Slash (/)" },
  { value: "+", title: "Plus (+)" },
  { value: "*", title: "Asterisk (*)" },
  { value: "|", title: "Pipe (|)" },
  { value: "", title: "None" },
  { value: "digit", title: "Random Digit (0–9)" },
];

function draftFromProfile(profile: PasswordProfile): PasswordDraft {
  const config = clonePasswordConfig(createDefaultConfig());
  config.type = profile.type;
  if (profile.random) {
    config.random = { ...profile.random, policy: { ...profile.random.policy } };
  }
  if (profile.memorable) {
    config.memorable = { ...profile.memorable };
  }
  if (profile.pin) {
    config.pin = { ...profile.pin };
  }
  if (profile.pattern) {
    config.pattern = { ...profile.pattern };
  }
  return toDraft(config);
}

export function ProfileEditor(props: {
  profile: PasswordProfile;
  onSubmit: (profile: PasswordProfile) => Promise<boolean>;
}) {
  const { pop } = useNavigation();
  const [name, setName] = useState(props.profile.name);
  const [draft, setDraft] = useState<PasswordDraft>(() => draftFromProfile(props.profile));
  const initialSeparator = draft.memorable.separator;
  const initialSeparatorIsPreset = SEPARATORS.some((item) => item.value === initialSeparator);
  const [separatorChoice, setSeparatorChoice] = useState(initialSeparatorIsPreset ? initialSeparator : "custom");
  const [customSeparator, setCustomSeparator] = useState(initialSeparatorIsPreset ? "" : initialSeparator);
  const validation = validateDraft(draft);
  const errors = validation.ok ? [] : validation.errors;
  const trimmed = name.trim();
  const nameError =
    trimmed.length === 0 || Array.from(trimmed).length > 40
      ? "Enter a profile name from 1 to 40 characters."
      : undefined;

  return (
    <Form
      enableDrafts={false}
      navigationTitle={props.profile.name === "" ? "New Profile" : "Edit Profile"}
      actions={
        <ActionPanel>
          <Action
            title="Save Profile"
            icon={Icon.Check}
            onAction={() => {
              if (nameError || !validation.ok) {
                return;
              }
              void props.onSubmit(profileFromActiveMode(validation.config, trimmed, props.profile.id)).then((saved) => {
                if (saved) {
                  pop();
                }
              });
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Type"
        text={
          draft.type === "random"
            ? "Random"
            : draft.type === "memorable"
              ? "Memorable"
              : draft.type === "pattern"
                ? "Pattern"
                : "PIN"
        }
      />
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Work"
        value={name}
        error={name.length === 0 ? undefined : nameError}
        onChange={setName}
      />
      {draft.type === "random" ? (
        <>
          <Form.TextField
            id="length"
            title="Length"
            placeholder="20"
            value={draft.random.length}
            error={fieldError(errors, "length")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, length: value } })}
          />
          <Form.Checkbox
            id="uppercase"
            label="Uppercase"
            value={draft.random.uppercase}
            onChange={() => setDraft(toggleRandomCategory(draft, "uppercase"))}
          />
          <Form.Checkbox
            id="lowercase"
            label="Lowercase"
            value={draft.random.lowercase}
            onChange={() => setDraft(toggleRandomCategory(draft, "lowercase"))}
          />
          <Form.Checkbox
            id="numbers"
            label="Numbers"
            value={draft.random.numbers}
            onChange={() => setDraft(toggleRandomCategory(draft, "numbers"))}
          />
          <Form.Checkbox
            id="symbols"
            label="Symbols"
            value={draft.random.symbols}
            onChange={() => setDraft(toggleRandomCategory(draft, "symbols"))}
          />
          {draft.random.symbols ? (
            <Form.TextField
              id="customSymbols"
              title="Custom Symbols"
              placeholder="!@#$%^&*-_=+?"
              value={draft.random.customSymbols}
              error={fieldError(errors, "customSymbols")}
              onChange={(value) => setDraft({ ...draft, random: { ...draft.random, customSymbols: value } })}
            />
          ) : null}
          <Form.TextField
            id="excludedCharacters"
            title="Excluded Characters"
            placeholder="Optional"
            value={draft.random.excludedCharacters}
            error={fieldError(errors, "excludedCharacters")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, excludedCharacters: value } })}
          />
          <Form.Checkbox
            id="excludeAmbiguous"
            label="Exclude Ambiguous Characters"
            value={draft.random.excludeAmbiguous}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, excludeAmbiguous: value } })}
          />
          <Form.TextField
            id="minimumLength"
            title="Minimum Length"
            placeholder="4"
            value={draft.random.minimumLength}
            error={fieldError(errors, "minimumLength")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, minimumLength: value } })}
          />
          <Form.TextField
            id="maximumLength"
            title="Maximum Length"
            placeholder="128"
            value={draft.random.maximumLength}
            error={fieldError(errors, "maximumLength")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, maximumLength: value } })}
          />
          <Form.TextField
            id="minimumUppercase"
            title="Minimum Uppercase"
            placeholder="1"
            value={draft.random.minimumUppercase}
            error={fieldError(errors, "minimumUppercase")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, minimumUppercase: value } })}
          />
          <Form.TextField
            id="minimumLowercase"
            title="Minimum Lowercase"
            placeholder="1"
            value={draft.random.minimumLowercase}
            error={fieldError(errors, "minimumLowercase")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, minimumLowercase: value } })}
          />
          <Form.TextField
            id="minimumDigits"
            title="Minimum Digits"
            placeholder="1"
            value={draft.random.minimumDigits}
            error={fieldError(errors, "minimumDigits")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, minimumDigits: value } })}
          />
          <Form.TextField
            id="minimumSymbols"
            title="Minimum Symbols"
            placeholder="1"
            value={draft.random.minimumSymbols}
            error={fieldError(errors, "minimumSymbols")}
            onChange={(value) => setDraft({ ...draft, random: { ...draft.random, minimumSymbols: value } })}
          />
        </>
      ) : null}
      {draft.type === "memorable" ? (
        <>
          <Form.TextField
            id="wordCount"
            title="Word Count"
            placeholder="6"
            value={draft.memorable.wordCount}
            error={fieldError(errors, "wordCount")}
            onChange={(value) => setDraft({ ...draft, memorable: { ...draft.memorable, wordCount: value } })}
          />
          <Form.Checkbox
            id="capitalize"
            label="Capitalize First Letter"
            value={draft.memorable.capitalization !== "lower"}
            onChange={(value) =>
              setDraft({
                ...draft,
                memorable: { ...draft.memorable, capitalization: value ? "first" : "lower" },
              })
            }
          />
          <Form.Checkbox
            id="fullWords"
            label="Use Full Words"
            value={draft.memorable.useFullWords}
            onChange={(value) => setDraft({ ...draft, memorable: { ...draft.memorable, useFullWords: value } })}
          />
          <Form.Dropdown
            id="separator"
            title="Separator"
            value={separatorChoice}
            onChange={(value) => {
              setSeparatorChoice(value);
              setDraft({
                ...draft,
                memorable: { ...draft.memorable, separator: value === "custom" ? customSeparator : value },
              });
            }}
          >
            {SEPARATORS.map((separator) => (
              <Form.Dropdown.Item key={separator.title} value={separator.value} title={separator.title} />
            ))}
            <Form.Dropdown.Item value="custom" title="Custom" />
          </Form.Dropdown>
          <Form.TextField
            id="customSeparator"
            title="Custom Separator"
            placeholder=".."
            value={customSeparator}
            error={
              separatorChoice === "custom"
                ? memorableSeparatorError({
                    separator: customSeparator,
                    useFullWords: draft.memorable.useFullWords,
                    capitalization: draft.memorable.capitalization,
                    minWordLength: Number(draft.memorable.minWordLength),
                    maxWordLength: Number(draft.memorable.maxWordLength),
                    wordListId: draft.memorable.wordListId,
                  })
                : undefined
            }
            onChange={(value) => {
              setCustomSeparator(value);
              setSeparatorChoice("custom");
              setDraft({ ...draft, memorable: { ...draft.memorable, separator: value } });
            }}
          />
        </>
      ) : null}
      {draft.type === "pin" ? (
        <>
          <Form.TextField
            id="pinLength"
            title="PIN Length"
            placeholder="6"
            value={draft.pin.length}
            error={fieldError(errors, "pinLength")}
            onChange={(value) => setDraft({ ...draft, pin: { ...draft.pin, length: value } })}
          />
          <Form.TextField
            id="allowedDigits"
            title="Allowed Digits"
            placeholder="0123456789"
            value={draft.pin.allowedDigits}
            error={fieldError(errors, "allowedDigits")}
            onChange={(value) => setDraft({ ...draft, pin: { ...draft.pin, allowedDigits: value } })}
          />
          <Form.TextField
            id="excludedDigits"
            title="Excluded Digits"
            placeholder="0"
            value={draft.pin.excludedDigits}
            error={fieldError(errors, "excludedDigits")}
            info="Excluded digits are removed even when they are also allowed. Leading zeros are kept."
            onChange={(value) => setDraft({ ...draft, pin: { ...draft.pin, excludedDigits: value } })}
          />
          <Form.Checkbox
            id="noRepeat"
            label="No Repeated Digits"
            value={draft.pin.noRepeat}
            onChange={(value) => setDraft({ ...draft, pin: { ...draft.pin, noRepeat: value } })}
          />
        </>
      ) : null}
      {draft.type === "pattern" ? (
        <>
          <Form.TextField
            id="template"
            title="Template"
            placeholder="AAAA-9999-aaaa"
            value={draft.pattern.template}
            error={fieldError(errors, "template")}
            info="A uppercase, a lowercase, 9 digit, * symbol, # letter or digit. A backslash keeps the next character. Other characters are fixed and add no entropy."
            onChange={(value) => setDraft({ ...draft, pattern: { ...draft.pattern, template: value } })}
          />
          <Form.Checkbox
            id="patternAmbiguous"
            label="Exclude Ambiguous Characters"
            value={draft.pattern.excludeAmbiguous}
            onChange={(value) => setDraft({ ...draft, pattern: { ...draft.pattern, excludeAmbiguous: value } })}
          />
        </>
      ) : null}
    </Form>
  );
}
