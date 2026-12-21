import { formatCivilDate } from "../lib/preferences";
import { Action, ActionPanel, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { RomanDateResult } from "../lib/roman-calendar";

export function optionsSummary(result: RomanDateResult): string {
  const { yearCounting, numerals, gregorianShift } = result.options;
  return [
    yearCounting === "auc" ? "A.V.C." : "A.D.",
    numerals === "subtractive" ? "IV, IX" : "IIII, VIIII",
    result.options.translationLanguage === "fr"
      ? gregorianShift
        ? "décalage activé"
        : "sans décalage"
      : gregorianShift
        ? "adjustment on"
        : "adjustment off",
  ].join(" · ");
}

export function resultMarkdown(result: RomanDateResult): string {
  const french = result.options.translationLanguage === "fr";
  const lines = [
    `## ${result.capitals.join("<br>")}`,
    "",
    `*${result.full.join("<br>")}*`,
    "",
    result.weekdayNames,
    "",
    result.translation.join("<br>"),
    "",
    `**${french ? "Date civile" : "Civil date"}** : ${formatCivilDate(result.civil, true, result.options.translationLanguage)}  `,
    `**${french ? "Date julienne utilisée" : "Julian date used"}** : ${formatCivilDate(result.julian, false, result.options.translationLanguage)}  `,
    `**Options** : ${optionsSummary(result)}`,
  ];
  if (result.notes.length) lines.push("", "---", "", ...result.notes.map((n) => `- ${n}`));
  return lines.join("\n");
}

interface DetailToggle {
  showingDetail?: boolean;
  onToggleDetail?: () => void;
}

function CopyActions({
  text,
  result,
  showingDetail,
  onToggleDetail,
}: { text: string; result: RomanDateResult } & DetailToggle) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.CopyToClipboard title="Copy" content={text} />
        <Action.Paste title="Paste into Active App" content={text} />
        {onToggleDetail && (
          <Action
            title={showingDetail ? "Hide Details" : "Show Details"}
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={onToggleDetail}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy All (nunc.ch Format)"
          content={result.clipboardText}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.CopyToClipboard
          title="Copy Abbreviated Date with Year"
          content={`${result.abbreviated} ${result.yearAbbreviated}`}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        <Action.OpenInBrowser
          title="Open Calculator on nunc.ch"
          url="https://nunc.ch/latin/numeri-tempus/calculateur-de-date-romaine/"
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/** Sections communes à toutes les vues qui affichent une date romaine. */
export function RomanResultSections({
  result,
  title,
  showingDetail,
  onToggleDetail,
}: { result: RomanDateResult; title?: string } & DetailToggle) {
  const french = result.options.translationLanguage === "fr";
  const header = title ?? formatCivilDate(result.civil, true, result.options.translationLanguage);
  const detail = <List.Item.Detail markdown={resultMarkdown(result)} />;
  const toggle = { showingDetail, onToggleDetail };
  return (
    <>
      <List.Section title={header} subtitle={optionsSummary(result)}>
        <List.Item
          icon={{ source: Icon.Text, tintColor: Color.Red }}
          title={`${result.abbreviated} ${result.yearAbbreviated}`}
          subtitle={french ? "forme abrégée" : "abbreviated"}
          actions={<CopyActions text={`${result.abbreviated} ${result.yearAbbreviated}`} result={result} {...toggle} />}
          detail={detail}
        />
        <List.Item
          icon={{ source: Icon.Text, tintColor: Color.Orange }}
          title={result.capitals.join("  ")}
          subtitle={french ? "capitales épigraphiques" : "inscription capitals"}
          actions={<CopyActions text={result.capitals.join("\n")} result={result} {...toggle} />}
          detail={detail}
        />
        <List.Item
          icon={{ source: Icon.Book, tintColor: Color.Purple }}
          title={result.full[1]}
          subtitle={`${result.full[0]}, ${result.full[2]}`}
          actions={<CopyActions text={result.full.join("\n")} result={result} {...toggle} />}
          detail={detail}
        />
        <List.Item
          icon={{ source: Icon.SpeechBubble, tintColor: Color.Blue }}
          title={result.translation[1]}
          subtitle={`${result.translation[0]}, ${result.translation[2]}`}
          actions={<CopyActions text={result.translation.join(", ")} result={result} {...toggle} />}
          detail={detail}
        />
        <List.Item
          icon={{ source: Icon.Calendar, tintColor: Color.Green }}
          title={result.weekdayNames}
          actions={<CopyActions text={result.weekdayNames} result={result} {...toggle} />}
          detail={detail}
        />
      </List.Section>
      {result.notes.length > 0 && (
        <List.Section title={french ? "Remarques" : "Notes"}>
          {result.notes.map((note) => (
            <List.Item
              key={note}
              icon={{ source: Icon.Info, tintColor: Color.SecondaryText }}
              title={note}
              actions={<CopyActions text={note} result={result} {...toggle} />}
              detail={detail}
            />
          ))}
        </List.Section>
      )}
    </>
  );
}

export function ErrorItem({ message, hint }: { message: string; hint?: string }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
      title={message}
      description={hint}
      actions={
        <ActionPanel>
          <Action title="Options" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
