import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { showsCustomSymbols } from "./lib/mode-controls";
import { type PasswordDraft } from "./lib/types";
import { fieldError, validateDraft } from "./lib/validate";

export function AdvancedSettings(props: { draft: PasswordDraft; onChange: (draft: PasswordDraft) => void }) {
  const { pop } = useNavigation();
  const [draft, setDraft] = useState(props.draft);
  const validation = validateDraft(draft);
  const errors = validation.ok ? [] : validation.errors;

  function update(next: PasswordDraft): void {
    setDraft(next);
    props.onChange(next);
  }

  return (
    <Form
      enableDrafts={false}
      navigationTitle="Advanced Random Settings"
      actions={
        <ActionPanel>
          <Action title="Done" icon={Icon.Check} onAction={pop} />
        </ActionPanel>
      }
    >
      {draft.type === "random" ? (
        <>
          {showsCustomSymbols(draft.type, draft.random.symbols) ? (
            <Form.TextField
              id="customSymbols"
              title="Custom Symbols"
              placeholder="!@#$%^&*-_=+?"
              value={draft.random.customSymbols}
              error={fieldError(errors, "customSymbols")}
              info="Printable ASCII punctuation. Duplicates are removed."
              onChange={(value) => update({ ...draft, random: { ...draft.random, customSymbols: value } })}
            />
          ) : null}
          <Form.TextField
            id="excludedCharacters"
            title="Excluded Characters"
            placeholder="Optional"
            value={draft.random.excludedCharacters}
            error={fieldError(errors, "excludedCharacters")}
            info="Removed from every enabled set. Case is significant, so a and A are different."
            onChange={(value) => update({ ...draft, random: { ...draft.random, excludedCharacters: value } })}
          />
          <Form.Checkbox
            id="excludeAmbiguous"
            label="Exclude Ambiguous Characters"
            info="Removes 0, O, o, 1, l, I, and |."
            value={draft.random.excludeAmbiguous}
            error={fieldError(errors, "excludeAmbiguous")}
            onChange={(value) => update({ ...draft, random: { ...draft.random, excludeAmbiguous: value } })}
          />
          <Form.TextField
            id="minimumLength"
            title="Minimum Length"
            placeholder="4"
            value={draft.random.minimumLength}
            error={fieldError(errors, "minimumLength")}
            info="The selected length must be at least this many characters."
            onChange={(value) => update({ ...draft, random: { ...draft.random, minimumLength: value } })}
          />
          <Form.TextField
            id="maximumLength"
            title="Maximum Length"
            placeholder="128"
            value={draft.random.maximumLength}
            error={fieldError(errors, "maximumLength")}
            info="The selected length must be at most this many characters."
            onChange={(value) => update({ ...draft, random: { ...draft.random, maximumLength: value } })}
          />
          <Form.TextField
            id="minimumUppercase"
            title="Minimum Uppercase"
            placeholder="1"
            value={draft.random.minimumUppercase}
            error={fieldError(errors, "minimumUppercase")}
            info="Use 0 when uppercase may be absent. Turn uppercase off to require 0."
            onChange={(value) => update({ ...draft, random: { ...draft.random, minimumUppercase: value } })}
          />
          <Form.TextField
            id="minimumLowercase"
            title="Minimum Lowercase"
            placeholder="1"
            value={draft.random.minimumLowercase}
            error={fieldError(errors, "minimumLowercase")}
            onChange={(value) => update({ ...draft, random: { ...draft.random, minimumLowercase: value } })}
          />
          <Form.TextField
            id="minimumDigits"
            title="Minimum Digits"
            placeholder="1"
            value={draft.random.minimumDigits}
            error={fieldError(errors, "minimumDigits")}
            onChange={(value) => update({ ...draft, random: { ...draft.random, minimumDigits: value } })}
          />
          <Form.TextField
            id="minimumSymbols"
            title="Minimum Symbols"
            placeholder="1"
            value={draft.random.minimumSymbols}
            error={fieldError(errors, "minimumSymbols")}
            onChange={(value) => update({ ...draft, random: { ...draft.random, minimumSymbols: value } })}
          />
        </>
      ) : null}
    </Form>
  );
}
