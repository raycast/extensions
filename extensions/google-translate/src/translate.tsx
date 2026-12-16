import React, { ReactElement, useState } from "react";
import { List, showToast, Toast, Action, Icon, ActionPanel, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import {
  TRANSLATE_DEBOUNCE_MS,
  useAllLanguageSets,
  useDebouncedValue,
  usePreferences,
  usePreferencesLanguageSet,
  useSelectedLanguagesSet,
  useTextState,
} from "./hooks";
import { supportedLanguagesByCode } from "./languages";
import { LanguageManagerListDropdown } from "./LanguagesManager";
import { doubleWayTranslate, multiTranslate, playTTS } from "./simple-translate";
import { ConfigurableCopyPasteActions, OpenOnGoogleTranslateWebsiteAction, ToggleFullTextAction } from "./actions";
import { LanguageCodeSet } from "./types";

function handlePlayTTS(text: string, langTo: string, proxy?: string) {
  playTTS(text, langTo, proxy).catch((error) => {
    showToast({
      style: Toast.Style.Failure,
      title: "Could not play text-to-speech",
      message: error instanceof Error ? error.message : String(error),
    });
  });
}

const QuickLanguageSetShifterActions = () => {
  const [selectedLanguageSet, setSelectedLanguageSet] = useSelectedLanguagesSet();
  const preferencesLanguageSet = usePreferencesLanguageSet();
  const [languages] = useAllLanguageSets();
  const allLanguages = React.useMemo(() => [preferencesLanguageSet, ...languages], [preferencesLanguageSet, languages]);
  const selectedLanguageSetIndex = React.useMemo(
    () => allLanguages.findIndex((langSet) => JSON.stringify(langSet) === JSON.stringify(selectedLanguageSet)),
    [allLanguages, selectedLanguageSet],
  );

  return (
    <ActionPanel.Section title="Language Set">
      <Action
        title="Go to Previous Language Set"
        icon={Icon.ArrowUp}
        shortcut={Keyboard.Shortcut.Common.MoveUp}
        onAction={() => {
          if (selectedLanguageSetIndex <= 0) {
            setSelectedLanguageSet(allLanguages[allLanguages.length - 1]);
          } else {
            setSelectedLanguageSet(allLanguages[selectedLanguageSetIndex - 1]);
          }
        }}
      />
      <Action
        title="Go to Next Language Set"
        icon={Icon.ArrowDown}
        shortcut={Keyboard.Shortcut.Common.MoveDown}
        onAction={() => {
          if (selectedLanguageSetIndex >= allLanguages.length - 1) {
            setSelectedLanguageSet(allLanguages[0]);
          } else {
            setSelectedLanguageSet(allLanguages[selectedLanguageSetIndex + 1]);
          }
        }}
      />
    </ActionPanel.Section>
  );
};
const DoubleWayTranslateItem: React.FC<{
  value: string;
  selectedLanguageSet: LanguageCodeSet;
  toggleShowingDetail: () => void;
}> = ({ toggleShowingDetail, value, selectedLanguageSet }) => {
  const { data: results, isLoading } = usePromise(doubleWayTranslate, [value, selectedLanguageSet], {
    onError(error) {
      showToast({
        style: Toast.Style.Failure,
        title: "Could not translate",
        message: error.toString(),
      });
    },
  });

  if (isLoading) {
    return <List.EmptyView icon={Icon.Hourglass} title="Translating..." />;
  }

  return (
    <>
      {results?.map((r, index) => {
        const langFrom = supportedLanguagesByCode[r.langFrom];
        const langTo = supportedLanguagesByCode[r.langTo];
        const languages = `${langFrom.name} -> ${langTo.name}`;
        const tooltip = `${langFrom?.name} -> ${langTo?.name}`;
        return (
          <React.Fragment key={index}>
            <List.Item
              title={r.translatedText}
              accessories={[{ text: languages, tooltip: tooltip }]}
              detail={<List.Item.Detail markdown={r.translatedText} />}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <ConfigurableCopyPasteActions defaultActionsPrefix="Translation" value={r.translatedText} />
                    <ToggleFullTextAction onAction={() => toggleShowingDetail()} />
                    <Action
                      title="Play Text-To-Speech"
                      icon={Icon.Play}
                      shortcut={{ macOS: { modifiers: ["cmd"], key: "t" }, Windows: { modifiers: ["ctrl"], key: "t" } }}
                      onAction={() => handlePlayTTS(r.translatedText, r.langTo, selectedLanguageSet.proxy)}
                    />
                    <OpenOnGoogleTranslateWebsiteAction translationText={value} translation={r} />
                  </ActionPanel.Section>
                  <QuickLanguageSetShifterActions />
                </ActionPanel>
              }
            />
            {r.pronunciationText && (
              <List.Item
                title={r.pronunciationText}
                accessories={[{ text: languages, tooltip: tooltip }]}
                detail={<List.Item.Detail markdown={r.pronunciationText} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <ConfigurableCopyPasteActions value={r.pronunciationText} />
                      <ToggleFullTextAction onAction={() => toggleShowingDetail()} />
                      <OpenOnGoogleTranslateWebsiteAction translationText={value} translation={r} />
                    </ActionPanel.Section>
                    <QuickLanguageSetShifterActions />
                  </ActionPanel>
                }
              />
            )}
          </React.Fragment>
        );
      })}
    </>
  );
};

const MultiTranslateItems: React.FC<{
  value: string;
  selectedLanguageSet: LanguageCodeSet;
  toggleShowingDetail: () => void;
}> = ({ toggleShowingDetail, value, selectedLanguageSet }) => {
  const { data: results, isLoading } = usePromise(multiTranslate, [value, selectedLanguageSet], {
    onError(error) {
      showToast({
        style: Toast.Style.Failure,
        title: "Could not translate",
        message: error.toString(),
      });
    },
  });

  if (isLoading) {
    return <List.EmptyView icon={Icon.Hourglass} title="Translating..." />;
  }

  return (
    <>
      {results?.map((r, index) => {
        const langFrom = supportedLanguagesByCode[r.langFrom];
        const langTo = supportedLanguagesByCode[r.langTo];
        const languages = `${langFrom.name} -> ${langTo.name}`;
        const tooltip = `${langFrom?.name} -> ${langTo?.name}`;
        return (
          <React.Fragment key={index}>
            <List.Item
              title={r.translatedText}
              accessories={[{ text: languages, tooltip: tooltip }]}
              detail={<List.Item.Detail markdown={r.translatedText} />}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <ConfigurableCopyPasteActions defaultActionsPrefix="Translation" value={r.translatedText} />
                    <ToggleFullTextAction onAction={() => toggleShowingDetail()} />
                    <Action
                      title="Play Text-To-Speech"
                      icon={Icon.Play}
                      shortcut={{ macOS: { modifiers: ["cmd"], key: "t" }, Windows: { modifiers: ["ctrl"], key: "t" } }}
                      onAction={() => handlePlayTTS(r.translatedText, r.langTo, selectedLanguageSet.proxy)}
                    />
                    <OpenOnGoogleTranslateWebsiteAction translationText={value} translation={r} />
                  </ActionPanel.Section>
                  <QuickLanguageSetShifterActions />
                </ActionPanel>
              }
            />
            {r.pronunciationText && (
              <List.Item
                title={r.pronunciationText}
                accessories={[{ text: languages, tooltip: tooltip }]}
                detail={<List.Item.Detail markdown={r.pronunciationText} />}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <ConfigurableCopyPasteActions value={r.pronunciationText} />
                      <ToggleFullTextAction onAction={() => toggleShowingDetail()} />
                      <OpenOnGoogleTranslateWebsiteAction translationText={value} translation={r} />
                    </ActionPanel.Section>
                    <QuickLanguageSetShifterActions />
                  </ActionPanel>
                }
              />
            )}
          </React.Fragment>
        );
      })}
    </>
  );
};

export default function Translate(): ReactElement {
  const [selectedLanguageSet] = useSelectedLanguagesSet();
  const { proxy, prioritizeCrossLanguage } = usePreferences();
  const [isShowingDetail, setIsShowingDetail] = useState(false);
  const [text, setText] = useTextState();
  const debouncedValue = useDebouncedValue(text, TRANSLATE_DEBOUNCE_MS);

  return (
    <List
      searchBarPlaceholder="Enter text to translate"
      searchText={text}
      onSearchTextChange={setText}
      isShowingDetail={isShowingDetail}
      searchBarAccessory={<LanguageManagerListDropdown />}
      actions={
        <ActionPanel>
          <QuickLanguageSetShifterActions />
        </ActionPanel>
      }
    >
      {selectedLanguageSet.langTo.length === 1 ? (
        <DoubleWayTranslateItem
          value={debouncedValue}
          selectedLanguageSet={{ langFrom: selectedLanguageSet.langFrom, langTo: selectedLanguageSet.langTo, proxy }}
          toggleShowingDetail={() => setIsShowingDetail(!isShowingDetail)}
        />
      ) : (
        <MultiTranslateItems
          value={debouncedValue}
          selectedLanguageSet={{
            langFrom: selectedLanguageSet.langFrom,
            langTo: selectedLanguageSet.langTo,
            proxy,
            prioritizeCrossLanguage,
          }}
          toggleShowingDetail={() => setIsShowingDetail(!isShowingDetail)}
        />
      )}
    </List>
  );
}
