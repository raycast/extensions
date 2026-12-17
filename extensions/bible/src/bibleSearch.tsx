import {
  Action,
  ActionPanel,
  getPreferenceValues,
  getSelectedText,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import * as React from "react";
import { versions as bibleVersions } from "../assets/bible-versions.json";
import { isLargeTypeSupported, showLargeType } from "./largeType";
import { FormattingOptions, ReferenceSearchResult } from "./types";
import { useBibleSearch } from "./useBibleSearch";
import { DEFAULT_BIBLE_VERSION, useBibleVersion } from "./useBibleVersion";

type Preferences = Preferences.BibleSearch;

export default function Command(props: LaunchProps<{ arguments: Partial<Arguments.BibleSearch> }>) {
  const { includeCopyright, includeVerseNumbers, includeReferences, oneVersePerLine, separatePassages } =
    getPreferenceValues<Preferences>();

  const { ref: initialRef, version: initialVersion } = props.arguments;
  const parsedVersion = initialVersion ? versionFromAbbrev(initialVersion) : undefined;

  const [ref, setRef] = React.useState(initialRef ?? "");
  const [version, setVersion] = useBibleVersion(parsedVersion?.id);

  const { data: searchResult, isLoading, error } = useBibleSearch({ search: ref, version: version });

  React.useEffect(() => {
    // If opened with a hotkey, the arguments will be undefined
    const isHotkeyLaunch = initialRef === undefined && initialVersion === undefined;
    // If not launched with a hotkey, but provided no arguments (user triggers command without typing anything),
    // the arguments will be empty strings
    const launchedWithNoArguments = initialRef === "" && initialVersion === "";
    // In either of these cases, try to get the selected text and use that as the search query
    if (isHotkeyLaunch || launchedWithNoArguments) {
      getSelectedText()
        .then((selectedText) => {
          if (selectedText.trim()) {
            const parsed = parseReference(selectedText);
            setRef(parsed.ref);
            if (parsed.version) {
              setVersion(parsed.version);
            }
          }
        })
        .catch(() => {
          // No text is selected – do nothing
        });
    }
  }, [initialRef, initialVersion]);

  React.useEffect(() => {
    if (initialVersion && !parsedVersion) {
      showToast({
        title: `Unknown version "${initialVersion}"`,
        message: "Using your last selected version instead",
        style: Toast.Style.Failure,
      });
    }
  }, [initialVersion]);

  React.useEffect(() => {
    if (error) {
      showToast({ title: "Error", message: error.message, style: Toast.Style.Failure });
    }
  }, [error]);

  function renderSearchResults() {
    if (!searchResult || searchResult.passages.length === 0) {
      return (
        <List.EmptyView
          title={isLoading ? "Searching..." : ref === "" ? "Start Typing to Search" : "No Results"}
          icon="extension-icon-64.png"
        />
      );
    }
    const formattingOptions: FormattingOptions = {
      includeCopyright,
      includeVerseNumbers,
      includeReferences,
      oneVersePerLine,
    };
    if (!separatePassages) {
      return <PassageItem searchResult={searchResult} formattingOptions={formattingOptions} />;
    }
    return searchResult.passages.map((passage) => {
      // Create a search result with just this passage
      const passageUrl = new URL(searchResult.url);
      passageUrl.searchParams.set("search", passage.reference);
      const passageResult = { ...searchResult, passages: [passage], url: passageUrl.toString() };
      return <PassageItem key={passage.reference} searchResult={passageResult} formattingOptions={formattingOptions} />;
    });
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={searchResult && searchResult.passages.length > 0}
      searchText={ref}
      throttle={true}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Select Bible Version"
          onChange={(version) => setVersion(version)}
          value={version ?? DEFAULT_BIBLE_VERSION}
        >
          {bibleVersions.map(({ id, name, abbrev }) => (
            <List.Dropdown.Item title={`${name} (${abbrev})`} value={id} key={id} />
          ))}
        </List.Dropdown>
      }
      onSearchTextChange={(search) => setRef(search)}
    >
      {renderSearchResults()}
    </List>
  );
}

const copyShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "enter" },
  Windows: { modifiers: ["ctrl", "shift"], key: "enter" },
};

function PassageItem(props: { searchResult: ReferenceSearchResult; formattingOptions: FormattingOptions }) {
  const { searchResult, formattingOptions } = props;
  const clipboardText = createClipboardText(formattingOptions, searchResult);
  return (
    <List.Item
      title={searchResult.passages.map((p) => p.reference).join("; ")}
      detail={<List.Item.Detail markdown={createMarkdown(formattingOptions, searchResult)} />}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard content={clipboardText} />
          <Action.Paste content={clipboardText} shortcut={copyShortcut} />
          <Action.OpenInBrowser
            title="Open in BibleGateway"
            url={searchResult.url}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
          {isLargeTypeSupported && (
            <Action
              title="Show in Large Type"
              icon={Icon.Text}
              shortcut={{ modifiers: ["cmd"], key: "l" }}
              onAction={() => showLargeType(clipboardText)}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

function createMarkdown(prefs: FormattingOptions, searchResult: ReferenceSearchResult) {
  // Markdown needs two trailing spaces for a line break
  const formattedPassages = formatPassages(prefs, searchResult, "  \n");
  if (prefs.includeCopyright && searchResult.copyright) {
    return `${formattedPassages}\n\n---\n\n*${searchResult.copyright}*`;
  }
  return formattedPassages;
}

function createClipboardText(prefs: FormattingOptions, searchResult: ReferenceSearchResult) {
  return formatPassages(prefs, searchResult, "\n");
}

function formatPassages(prefs: FormattingOptions, searchResult: ReferenceSearchResult, lineBreak: string) {
  const { includeReferences, includeVerseNumbers, oneVersePerLine } = prefs;
  return searchResult.passages
    .map((passage) => {
      const verses = passage.verses
        .map((v) => (includeVerseNumbers ? `[${v.verse}] ${v.text}` : v.text))
        .join(oneVersePerLine ? lineBreak : " ");
      return includeReferences ? `${verses}${lineBreak}${passage.reference} (${searchResult.version})` : verses;
    })
    .join("\n\n")
    .trim();
}

/**
 * Simple parser for bible references.
 *
 * Parses "John 3:16 NIV" into { ref: "John 3:16", version: "NIV" }
 * Parses "John3:16 (NIV)" into { ref: "John3:16", version: "NIV" }
 * Parses "John 3:16" into { ref: "John 3:16", version: undefined }
 * Parses "John3:16 (ZZZZ)" into { ref: "John3:16 (ZZZZ)", version: undefined }
 */
function parseReference(reference: string): { ref: string; version: string | undefined } {
  const trimmedReference = reference.trim().replace(/\s+/g, " ");
  const parts = trimmedReference.split(" ");
  const lastWord = parts.pop();
  const version = lastWord ? versionFromAbbrev(lastWord) : undefined;
  const refWithoutVersion = lastWord && version ? parts.join(" ") : trimmedReference;
  return { ref: refWithoutVersion, version: version?.id };
}

function versionFromAbbrev(maybeVersionAbbrev: string) {
  const abbrev = maybeVersionAbbrev
    .replace(/[()[\]]/g, "") // remove brackets and parentheses
    .toUpperCase();
  return bibleVersions.find((v) => v.abbrev === abbrev);
}
