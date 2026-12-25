import { translate } from "../vendor/@iamtraction-translate/src";
import { LanguageCode } from "./languages";
import { LanguageCodeSet } from "./types";

export const AUTO_DETECT = "auto";

export type SimpleTranslateResult = {
  originalText: string;
  translatedText: string;
  pronunciationText?: string;
  langFrom: LanguageCode;
  langTo: LanguageCode;
  proxy?: string;
};

export class TranslateError extends Error {}

const extractPronounceTextFromRaw = (raw: unknown) => {
  if (!Array.isArray(raw) || !Array.isArray(raw[0]) || !Array.isArray(raw[0][1])) {
    return undefined;
  }

  // Target romanization is at [2]. Source pronunciation is at [3] when the
  // target script does not need a separate romanization.
  const pronunciation = raw[0][1][2] || raw[0][1][3];
  return typeof pronunciation === "string" ? pronunciation : undefined;
};

function isSameLanguage(lang1: string, lang2: string): boolean {
  if (!lang1 || !lang2) return false;
  const l1 = lang1.toLowerCase();
  const l2 = lang2.toLowerCase();
  if (l1 === l2) return true;
  return l1.split("-")[0] === l2.split("-")[0];
}

export async function simpleTranslate(text: string, options: LanguageCodeSet): Promise<SimpleTranslateResult> {
  try {
    if (!text) {
      return {
        originalText: text,
        translatedText: "",
        pronunciationText: "",
        langFrom: options.langFrom,
        langTo: options.langTo[0],
      };
    }

    let targetLang = options.langTo[0];

    if (options.langFrom !== AUTO_DETECT && isSameLanguage(options.langFrom, targetLang) && options.langTo.length > 1) {
      targetLang = options.langTo[1];
    }

    let translated = await translate(text, {
      from: options.langFrom,
      to: targetLang,
      raw: true,
      proxy: options.proxy,
    });

    let detectedLangFrom = translated?.from?.language?.iso as LanguageCode;

    if (options.langFrom === AUTO_DETECT && isSameLanguage(detectedLangFrom, targetLang) && options.langTo.length > 1) {
      targetLang = options.langTo[1];
      translated = await translate(text, {
        from: detectedLangFrom,
        to: targetLang,
        raw: true,
        proxy: options.proxy,
      });
      detectedLangFrom = translated?.from?.language?.iso as LanguageCode;
    }

    return {
      originalText: text,
      translatedText: translated.text,
      pronunciationText: extractPronounceTextFromRaw(translated?.raw),
      langFrom: detectedLangFrom,
      langTo: targetLang,
    };
  } catch (err) {
    if (err instanceof Error) {
      if (err.name === "TooManyRequestsError") {
        const error = new TranslateError();
        error.name = "Too many requests";
        error.message = "please try again later";
        throw error;
      }

      const error = new TranslateError();
      error.name = err.name;
      error.message = err.message;
      throw error;
    }

    throw err;
  }
}

export async function multiTranslate(text: string, options: LanguageCodeSet): Promise<SimpleTranslateResult[]> {
  if (!text) {
    return [];
  }

  const results = await Promise.all(
    options.langTo.map((langTo) =>
      simpleTranslate(text, {
        langFrom: options.langFrom,
        langTo: [langTo],
        proxy: options.proxy,
      }),
    ),
  );

  const validResults = results.filter(Boolean) as SimpleTranslateResult[];

  // By default, preserve the user-configured target language order (results are
  // already returned in `options.langTo` order). Only when the user opts in via
  // the "Prioritize cross-language translations" preference do we move
  // same-language results (e.g. English -> English) to the bottom.
  if (options.prioritizeCrossLanguage) {
    validResults.sort((a, b) => {
      const aIsSame = isSameLanguage(a.langFrom, a.langTo);
      const bIsSame = isSameLanguage(b.langFrom, b.langTo);
      if (aIsSame && !bIsSame) return 1;
      if (!aIsSame && bIsSame) return -1;
      return 0;
    });
  }

  return validResults;
}

export async function doubleWayTranslate(text: string, options: LanguageCodeSet) {
  if (!text) {
    return [];
  }

  if (options.langFrom === AUTO_DETECT) {
    const translated1 = await simpleTranslate(text, {
      langFrom: options.langFrom,
      langTo: options.langTo,
      proxy: options.proxy,
    });

    if (translated1?.langFrom) {
      const translated2 = await simpleTranslate(translated1.translatedText, {
        langFrom: translated1.langTo,
        langTo: [translated1.langFrom],
        proxy: options.proxy,
      });

      return [translated1, translated2];
    }

    return [];
  } else {
    let targetLang = options.langTo[0];
    if (isSameLanguage(options.langFrom, targetLang) && options.langTo.length > 1) {
      targetLang = options.langTo[1];
    }
    return await Promise.all([
      simpleTranslate(text, {
        langFrom: options.langFrom,
        langTo: [targetLang],
        proxy: options.proxy,
      }),
      simpleTranslate(text, {
        langFrom: targetLang,
        langTo: [options.langFrom],
        proxy: options.proxy,
      }),
    ]);
  }
}
