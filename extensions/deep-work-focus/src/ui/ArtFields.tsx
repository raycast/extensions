import { Form } from "@raycast/api";
import type { Art, ArtIntervalSec } from "../lib/types.ts";
import { ART_INTERVALS, ART_THEMES, CUSTOM_THEME_VALUE, PREFS_THEME_VALUE, resolveTheme } from "../lib/art-themes.ts";

export type ArtFieldsState = {
  themeChoice: string;
  customTheme: string;
  interval: string;
};

export function artFromFields(fields: ArtFieldsState, base: Art): Art {
  const interval = Number(fields.interval);
  return {
    ...base,
    theme: resolveTheme(fields.themeChoice, fields.customTheme),
    intervalSec: (interval === 60 || interval === 180 || interval === 300 || interval === 600
      ? interval
      : base.intervalSec) as ArtIntervalSec,
  };
}

export function ArtFields({
  state,
  onChange,
  allowPreferences,
}: {
  state: ArtFieldsState;
  onChange: (next: ArtFieldsState) => void;
  allowPreferences?: boolean;
}) {
  return (
    <>
      <Form.Dropdown
        id="artTheme"
        title="Art Theme"
        value={state.themeChoice}
        onChange={(v) => onChange({ ...state, themeChoice: v })}
        info="Pick a theme or choose Custom Prompt and type anything (e.g. “Venetian architecture”). The Art Institute of Chicago and The Met are searched for matching public-domain art, cached locally for offline use."
      >
        {allowPreferences && <Form.Dropdown.Item value={PREFS_THEME_VALUE} title="Use Extension Preferences" />}
        {ART_THEMES.map((t) => (
          <Form.Dropdown.Item key={t.value || "default"} value={t.value} title={t.title} />
        ))}
        <Form.Dropdown.Item value={CUSTOM_THEME_VALUE} title="Custom Prompt…" />
      </Form.Dropdown>
      {state.themeChoice === CUSTOM_THEME_VALUE && (
        <Form.TextField
          id="artPrompt"
          title="Art Prompt"
          placeholder="Dutch Golden Age seascapes"
          value={state.customTheme}
          onChange={(v) => onChange({ ...state, customTheme: v })}
        />
      )}
      {state.themeChoice !== PREFS_THEME_VALUE && (
        <Form.Dropdown
          id="artInterval"
          title="Rotation Interval"
          value={state.interval}
          onChange={(v) => onChange({ ...state, interval: v })}
        >
          {ART_INTERVALS.map((i) => (
            <Form.Dropdown.Item key={i.value} value={String(i.value)} title={i.title} />
          ))}
        </Form.Dropdown>
      )}
    </>
  );
}
