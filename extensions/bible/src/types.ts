export interface ReferenceSearchResult {
  url: string;
  passages: BiblePassage[];
  /** Version abbreviation, e.g. "ESV" */
  version: string;
  copyright: string;
}

export interface BiblePassage {
  verses: Verse[];
  reference: string;
}

export interface Verse {
  chapter: number;
  verse: number;
  text: string;
}

export interface FormattingOptions {
  includeVerseNumbers?: boolean;
  includeCopyright?: boolean;
  includeReferences?: boolean;
  oneVersePerLine?: boolean;
}
