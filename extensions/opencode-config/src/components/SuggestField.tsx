import { Form, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { loadSuggestions, Suggestion } from "../lib/suggestion-sources";
import type { Scope } from "../lib/scope";
import type { SuggestionKind } from "../lib/suggestions";

export const UNSET = "__unset__";

export function useSuggestions(kind: SuggestionKind | undefined, scope: Scope) {
  return useCachedPromise((k: string, s: Scope) => loadSuggestions(k as SuggestionKind, s), [kind ?? "", scope], {
    execute: Boolean(kind),
    keepPreviousData: true,
  });
}

export interface SuggestFieldProps {
  id: string;
  title: string;
  /** Selected value, or UNSET. */
  value: string;
  onChange: (value: string) => void;
  error?: string;
  info?: string;
  kind: SuggestionKind;
  scope: Scope;
  unsetTitle?: string;
  /** Hide the "not set" choice, for required fields. */
  required?: boolean;
}

/** A searchable dropdown of known values that also accepts anything typed into its search bar. */
export function SuggestField({
  id,
  title,
  value,
  onChange,
  error,
  info,
  kind,
  scope,
  unsetTitle,
  required,
}: SuggestFieldProps) {
  const [search, setSearch] = useState("");
  const { data, isLoading } = useSuggestions(kind, scope);
  const options = data ?? [];
  const known = new Set(options.map((o) => o.value));
  const typed = search.trim();
  const sections = new Map<string, Suggestion[]>();
  for (const option of options) sections.set(option.section, [...(sections.get(option.section) ?? []), option]);
  const noun = kind === "model" ? "model" : kind === "agent" ? "agent" : "theme";

  return (
    <Form.Dropdown
      id={id}
      title={title}
      value={value}
      onChange={onChange}
      error={error}
      info={info}
      isLoading={isLoading}
      filtering
      onSearchTextChange={setSearch}
      placeholder={`Search or type a ${noun}`}
    >
      {!required && <Form.Dropdown.Item title={unsetTitle ?? "Not Set"} value={UNSET} icon={Icon.Circle} />}
      {typed && !known.has(typed) && <Form.Dropdown.Item title={`Use "${typed}"`} value={typed} icon={Icon.Plus} />}
      {value !== UNSET && value && !known.has(value) && value !== typed && (
        <Form.Dropdown.Item title={value} value={value} icon={Icon.Pencil} />
      )}
      {[...sections.entries()].map(([section, items]) => (
        <Form.Dropdown.Section key={section} title={section}>
          {items.map((item) => (
            <Form.Dropdown.Item key={item.value} title={item.title} value={item.value} />
          ))}
        </Form.Dropdown.Section>
      ))}
    </Form.Dropdown>
  );
}
