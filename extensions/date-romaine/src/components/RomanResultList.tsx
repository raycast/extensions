import { t, formatCivilDate } from "../lib/preferences";
import { Action, ActionPanel, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { RomanDateResult } from "../lib/roman-calendar";

export function optionsSummary(result: RomanDateResult): string {
  const { yearCounting, numerals, gregorianShift } = result.options;
  return [
    yearCounting === "auc" ? "A.V.C." : "A.D.",
    numerals === "subtractive" ? "IV, IX" : "IIII, VIIII",
    gregorianShift ? t("adjustment on", "décalage : oui") : t("adjustment off", "décalage : non"),
  ].join(" · ");
}

export function resultMarkdown(result: RomanDateResult): string {
  const lines = [
    `## ${result.capitals.join("<br>")}`,
    "",
    `*${result.full.join("<br>")}*`,
    "",
    result.translation.join("<br>"),
    "",
    `**${t("Civil date", "Date civile")}** : ${formatCivilDate(result.civil, true)}  `,
    `**${t("Julian date used", "Date julienne utilisée")}** : ${formatCivilDate(result.julian)}  `,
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
        <Action.CopyToClipboard title={t("Copy", "Copier")} content={text} />
        <Action.Paste title={t("Paste into Active App", "Coller dans l'app au premier plan")} content={text} />
        {onToggleDetail && (
          <Action
            title={showingDetail ? t("Hide Details", "Masquer le détail") : t("Show Details", "Afficher le détail")}
            icon={Icon.Sidebar}
            shortcut={{ modifiers: ["cmd"], key: "d" }}
            onAction={onToggleDetail}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title={t("Copy All (nunc.ch Format)", "Copier tout (comme sur nunc.ch)")}
          content={result.clipboardText}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action.CopyToClipboard
          title={t("Copy Abbreviated Date with Year", "Copier la forme abrégée avec l'année")}
          content={`${result.abbreviated} ${result.yearAbbreviated}`}
          shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={t("Preferences (Language, Year, Numerals, Adjustment)", "Options (A.V.C., chiffres, décalage)")}
          icon={Icon.Gear}
          onAction={openExtensionPreferences}
        />
        <Action.OpenInBrowser
          title={t("Open Calculator on nunc.ch", "Ouvrir le calculateur de nunc.ch")}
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
  const header = title ?? formatCivilDate(result.civil, true);
  const detail = <List.Item.Detail markdown={resultMarkdown(result)} />;
  const toggle = { showingDetail, onToggleDetail };
  return (
    <>
      <List.Section title={header} subtitle={optionsSummary(result)}>
        <List.Item
          icon={{ source: Icon.Text, tintColor: Color.Red }}
          title={`${result.abbreviated} ${result.yearAbbreviated}`}
          subtitle={t("abbreviated", "forme abrégée")}
          actions={<CopyActions text={`${result.abbreviated} ${result.yearAbbreviated}`} result={result} {...toggle} />}
          detail={detail}
        />
        <List.Item
          icon={{ source: Icon.Text, tintColor: Color.Orange }}
          title={result.capitals.join("  ")}
          subtitle={t("inscription capitals", "capitales épigraphiques")}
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
      </List.Section>
      {result.notes.length > 0 && (
        <List.Section title={t("Notes", "Remarques")}>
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
