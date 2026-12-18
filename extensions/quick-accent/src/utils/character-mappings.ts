// Character data transcribed from Microsoft PowerToys' Quick Accent module:
// https://github.com/microsoft/PowerToys/blob/main/src/modules/poweraccent/PowerAccent.Common/CharacterMappings.cs
// Copyright (c) Microsoft Corporation. Licensed under the MIT license.
//
// The registry order below mirrors `CharacterMappings.All`, popup ordering mirrors
// `CharacterMappings.GroupDisplayOrder` + `CharacterMappings.DisplayOrder`, and
// uppercasing mirrors `PowerAccent.ToUpper`.

/** A base key of the Quick Accent popup (a `LetterKey` enum value from PowerToys). */
export type LetterKey =
  | "VK_0"
  | "VK_1"
  | "VK_2"
  | "VK_3"
  | "VK_4"
  | "VK_5"
  | "VK_6"
  | "VK_7"
  | "VK_8"
  | "VK_9"
  | "VK_A"
  | "VK_B"
  | "VK_C"
  | "VK_D"
  | "VK_E"
  | "VK_F"
  | "VK_G"
  | "VK_H"
  | "VK_I"
  | "VK_J"
  | "VK_K"
  | "VK_L"
  | "VK_M"
  | "VK_N"
  | "VK_O"
  | "VK_P"
  | "VK_Q"
  | "VK_R"
  | "VK_S"
  | "VK_T"
  | "VK_U"
  | "VK_V"
  | "VK_W"
  | "VK_X"
  | "VK_Y"
  | "VK_Z"
  | "VK_COMMA"
  | "VK_PERIOD"
  | "VK_MINUS"
  | "VK_SLASH_"
  | "VK_DIVIDE_"
  | "VK_MULTIPLY_"
  | "VK_PLUS"
  | "VK_BACKSLASH";

/** Identity of one character set (a `Language` enum value from PowerToys). */
export type CharacterSetId =
  | "SPECIAL"
  | "BE"
  | "BE_CYRL"
  | "BG"
  | "CA"
  | "CRH"
  | "CUR"
  | "CY"
  | "CZ"
  | "DK"
  | "GA"
  | "GD"
  | "DE"
  | "EL"
  | "EST"
  | "EPO"
  | "FI"
  | "FR"
  | "GRC"
  | "HR"
  | "HE"
  | "HU"
  | "IS"
  | "IPA"
  | "IT"
  | "KU"
  | "LT"
  | "MK"
  | "MT"
  | "MI"
  | "NL"
  | "NO"
  | "PI"
  | "PIE"
  | "PL"
  | "PT"
  | "PJT"
  | "RO"
  | "ROM"
  | "SK"
  | "SL"
  | "SP"
  | "SR"
  | "SR_CYRL"
  | "SV"
  | "TK"
  | "VI";

/** Group of a character set (a `LanguageGroup` enum value from PowerToys). */
export type CharacterSetGroup = "UserDefined" | "Language" | "Special";

export interface CharacterSet {
  id: CharacterSetId;
  /** Display name, from PowerToys' `QuickAccent_SelectedLanguage_*` resources. */
  name: string;
  group: CharacterSetGroup;
  characters: Partial<Record<LetterKey, string[]>>;
}

/** A single option of the popup, with the sets it originates from. */
export interface CharacterEntry {
  /** The character to insert (already uppercased when applicable). */
  char: string;
  /** Space-separated code points, e.g. `U+00E1`. */
  code: string;
  /** Display names of the sets that provide this character, in popup order. */
  sets: string[];
}

export const CHARACTER_SETS: readonly CharacterSet[] = [
  {
    id: "SPECIAL",
    name: "Special Characters",
    group: "Special",
    characters: {
      VK_0: ["₀", "⁰", "°", "↉", "₎", "⁾"],
      VK_1: ["₁", "¹", "½", "⅓", "¼", "⅕", "⅙", "⅐", "⅛", "⅑", "⅒"],
      VK_2: ["₂", "²", "⅔", "⅖"],
      VK_3: ["₃", "³", "¾", "⅗", "⅜"],
      VK_4: ["₄", "⁴", "⅘"],
      VK_5: ["₅", "⁵", "⅚", "⅝"],
      VK_6: ["₆", "⁶"],
      VK_7: ["₇", "⁷", "⅞"],
      VK_8: ["₈", "⁸", "∞"],
      VK_9: ["₉", "⁹", "₍", "⁽"],
      VK_A: ["ȧ", "ǽ", "∀", "ᵃ", "ₐ"],
      VK_B: ["ḃ", "ᵇ"],
      VK_C: ["ċ", "°C", "©", "ℂ", "∁", "ᶜ"],
      VK_D: ["ḍ", "ḋ", "∂", "ᵈ"],
      VK_E: ["∈", "∃", "∄", "∉", "ĕ", "ᵉ", "ₑ"],
      VK_F: ["ḟ", "°F", "ᶠ"],
      VK_G: ["ģ", "ǧ", "ġ", "ĝ", "ǥ", "ᵍ"],
      VK_H: ["ḣ", "ĥ", "ħ", "ʰ", "ₕ"],
      VK_I: ["ⁱ", "ᵢ"],
      VK_J: ["ĵ", "ʲ", "ⱼ"],
      VK_K: ["ķ", "ǩ", "ᵏ", "ₖ"],
      // ₺ is in VK_T for other languages, but not VK_L, so PowerToys adds it here.
      VK_L: ["ļ", "₺", "ˡ", "ₗ"],
      VK_M: ["ṁ", "ᵐ", "ₘ"],
      VK_N: ["ņ", "ṅ", "ⁿ", "ℕ", "№", "ₙ"],
      VK_O: ["ȯ", "∅", "⌀", "ᵒ", "ₒ"],
      VK_P: ["ṗ", "℗", "∏", "¶", "ᵖ", "ₚ", "‰", "‱"],
      VK_Q: ["ℚ", "𐞥"],
      VK_R: ["ṙ", "®", "ℝ", "ʳ", "ᵣ"],
      VK_S: ["ṡ", "§", "∑", "∫", "ˢ", "ₛ"],
      VK_T: ["ţ", "ṫ", "ŧ", "™", "ᵗ", "ₜ"],
      VK_U: ["ŭ", "ᵘ", "ᵤ"],
      VK_V: ["V̇", "ᵛ", "ᵥ"],
      VK_W: ["ẇ", "ʷ"],
      VK_X: ["ẋ", "×", "ˣ", "ₓ"],
      VK_Y: ["ẏ", "ꝡ", "ʸ"],
      VK_Z: ["ʒ", "ǯ", "ℤ", "ᶻ"],
      VK_COMMA: ["∙", "₋", "⁻", "–", "√", "‟", "⟪", "⟫", "‛", "⟨", "⟩", "″", "‴", "⁗"],
      VK_PERIOD: ["…", "⁝", "\u0300", "\u0301", "\u0302", "\u0303", "\u0304", "\u0308", "\u030B", "\u030C"],
      VK_MINUS: ["~", "‐", "‑", "‒", "–", "—", "―", "⁓", "−", "⸺", "⸻", "∓", "₋", "⁻"],
      VK_SLASH_: ["÷", "√", "‽", "⸘"],
      VK_DIVIDE_: ["÷", "√"],
      VK_MULTIPLY_: ["×", "⋅", "ˣ", "ₓ"],
      VK_PLUS: ["≤", "≥", "≠", "≈", "≙", "⊕", "⊗", "±", "≅", "≡", "₊", "⁺", "₌", "⁼"],
      VK_BACKSLASH: ["`", "~"],
    },
  },

  // Belarusian Latin
  {
    id: "BE",
    name: "Belarusian Latin",
    group: "Language",
    characters: {
      VK_C: ["ć", "č"],
      VK_L: ["ł"],
      VK_N: ["ń"],
      VK_S: ["ś", "š"],
      VK_U: ["ŭ"],
      VK_Z: ["ź", "ž"],
      VK_COMMA: ["„", "“", "«", "»"],
    },
  },

  {
    id: "BE_CYRL",
    name: "Belarusian Cyrillic",
    group: "Language",
    characters: {
      VK_E: ["ё"],
      VK_G: ["ґ"],
      VK_I: ["і"],
      VK_U: ["ў"],
      VK_COMMA: ["’", "„", "“", "«", "»"],
    },
  },

  {
    id: "BG",
    name: "Bulgarian",
    group: "Language",
    characters: {
      VK_E: ["€"],
      VK_I: ["ѝ"],
      VK_COMMA: ["„", "“", "«", "»"],
    },
  },

  {
    id: "CA",
    name: "Catalan",
    group: "Language",
    characters: {
      VK_1: ["¡"],
      VK_A: ["à", "á"],
      VK_C: ["ç"],
      VK_E: ["è", "é", "€"],
      VK_I: ["ì", "í", "ï"],
      VK_N: ["ñ"],
      VK_O: ["ò", "ó"],
      VK_U: ["ù", "ú", "ü"],
      VK_L: ["·"],
      VK_COMMA: ["¿", "?", "¡", "!", "«", "»", "“", "”", "‘", "’"],
      VK_SLASH_: ["¿"],
    },
  },

  {
    id: "CRH",
    name: "Crimean Tatar",
    group: "Language",
    characters: {
      VK_A: ["â"],
      VK_C: ["ç"],
      VK_E: ["€"],
      VK_G: ["ğ"],
      VK_H: ["₴"],
      VK_I: ["ı", "İ"],
      VK_N: ["ñ"],
      VK_O: ["ö"],
      VK_S: ["ş"],
      VK_T: ["₺"],
      VK_U: ["ü"],
    },
  },

  // Currency symbols. This is a "special" language group as it's not a spoken
  // language, but rather a set of symbols used across languages.
  {
    id: "CUR",
    name: "Currency",
    group: "Special",
    characters: {
      VK_B: ["฿", "в"], // Bulgarian Lev (лв)
      VK_C: ["¢", "₡", "č"], // Czech Koruna (Kč)
      VK_D: ["₫"],
      VK_E: ["€"],
      VK_F: ["ƒ"],
      VK_H: ["₴"],
      VK_K: ["₭"],
      VK_L: ["ł"], // Polish Złoty (zł)
      VK_N: ["л"], // Bulgarian Lev (лв)
      VK_M: ["₼"],
      VK_P: ["£", "₽", "₱"],
      VK_R: ["₹", "៛", "﷼"],
      VK_S: ["$", "₪"],
      VK_T: ["₮", "₺", "₸"],
      VK_W: ["₩"],
      VK_Y: ["¥"],
    },
  },

  {
    id: "CY",
    name: "Welsh",
    group: "Language",
    characters: {
      VK_A: ["â", "ä", "à", "á"],
      VK_E: ["ê", "ë", "è", "é"],
      VK_I: ["î", "ï", "ì", "í"],
      VK_O: ["ô", "ö", "ò", "ó"],
      VK_P: ["£"],
      VK_U: ["û", "ü", "ù", "ú"],
      VK_Y: ["ŷ", "ÿ", "ỳ", "ý"],
      VK_W: ["ŵ", "ẅ", "ẁ", "ẃ"],
      VK_COMMA: ["‘", "’", "“", "”"],
    },
  },

  {
    id: "CZ",
    name: "Czech",
    group: "Language",
    characters: {
      VK_A: ["á"],
      VK_C: ["č"],
      VK_D: ["ď"],
      VK_E: ["ě", "é"],
      VK_I: ["í"],
      VK_N: ["ň"],
      VK_O: ["ó"],
      VK_R: ["ř"],
      VK_S: ["š"],
      VK_T: ["ť"],
      VK_U: ["ů", "ú"],
      VK_Y: ["ý"],
      VK_Z: ["ž"],
      VK_COMMA: ["„", "“", "‚", "‘", "»", "«", "›", "‹"],
    },
  },

  {
    id: "DK",
    name: "Danish",
    group: "Language",
    characters: {
      VK_A: ["å", "æ"],
      VK_E: ["€"],
      VK_O: ["ø"],
      VK_COMMA: ["»", "«", "“", "”", "›", "‹", "‘", "’"],
    },
  },

  // Gaelic (Irish).
  {
    id: "GA",
    name: "Gaeilge",
    group: "Language",
    characters: {
      VK_A: ["á"],
      VK_E: ["é", "€"],
      VK_I: ["í"],
      VK_O: ["ó"],
      VK_U: ["ú"],
      VK_COMMA: ["“", "”", "‘", "’"],
    },
  },

  // Gaelic (Scottish).
  {
    id: "GD",
    name: "Gàidhlig",
    group: "Language",
    characters: {
      VK_A: ["à"],
      VK_E: ["è"],
      VK_I: ["ì"],
      VK_O: ["ò"],
      VK_P: ["£"],
      VK_U: ["ù"],
      VK_COMMA: ["“", "”", "‘", "’"],
    },
  },

  {
    id: "DE",
    name: "German",
    group: "Language",
    characters: {
      VK_A: ["ä"],
      VK_E: ["€"],
      VK_O: ["ö"],
      VK_S: ["ß"],
      VK_U: ["ü"],
      VK_COMMA: ["„", "“", "‚", "‘", "»", "«", "›", "‹"],
    },
  },

  {
    id: "EL",
    name: "Greek",
    group: "Language",
    characters: {
      VK_A: ["α", "ά"],
      VK_B: ["β"],
      VK_C: ["χ"],
      VK_D: ["δ"],
      VK_E: ["ε", "έ", "η", "ή", "€"],
      VK_F: ["φ"],
      VK_G: ["γ"],
      VK_I: ["ι", "ί"],
      VK_K: ["κ"],
      VK_L: ["λ"],
      VK_M: ["μ"],
      VK_N: ["ν"],
      VK_O: ["ο", "ό", "ω", "ώ"],
      VK_P: ["π", "φ", "ψ"],
      VK_R: ["ρ"],
      VK_S: ["σ", "ς"],
      VK_T: ["τ", "θ", "ϑ"],
      VK_U: ["υ", "ύ"],
      VK_X: ["ξ"],
      VK_Y: ["υ"],
      VK_Z: ["ζ"],
      VK_COMMA: ["“", "”", "«", "»"],
    },
  },

  {
    id: "EST",
    name: "Estonian",
    group: "Language",
    characters: {
      VK_A: ["ä"],
      VK_E: ["€"],
      VK_O: ["ö", "õ"],
      VK_U: ["ü"],
      VK_Z: ["ž"],
      VK_S: ["š"],
      VK_COMMA: ["„", "“", "«", "»"],
    },
  },

  {
    id: "EPO",
    name: "Esperanto",
    group: "Language",
    characters: {
      VK_C: ["ĉ"],
      VK_G: ["ĝ"],
      VK_H: ["ĥ"],
      VK_J: ["ĵ"],
      VK_S: ["ŝ"],
      VK_U: ["ŭ"],
    },
  },

  {
    id: "FI",
    name: "Finnish",
    group: "Language",
    characters: {
      VK_A: ["ä", "å"],
      VK_E: ["€"],
      VK_O: ["ö"],
      VK_COMMA: ["”", "’", "»"],
    },
  },

  {
    id: "FR",
    name: "French",
    group: "Language",
    characters: {
      VK_A: ["à", "â", "á", "ä", "ã", "æ"],
      VK_C: ["ç"],
      VK_E: ["é", "è", "ê", "ë", "€"],
      VK_I: ["î", "ï", "í", "ì"],
      VK_O: ["ô", "ö", "ó", "ò", "õ", "œ"],
      VK_U: ["û", "ù", "ü", "ú"],
      VK_Y: ["ÿ", "ý"],
      VK_COMMA: ["«", "»", "‹", "›", "“", "”", "‘", "’"],
    },
  },

  {
    id: "GRC",
    name: "Greek Polytonic",
    group: "Special",
    characters: {
      VK_A: [
        "α",
        "ἀ",
        "ἁ",
        "ὰ",
        "ά",
        "ᾶ",
        "ᾱ",
        "ᾰ",
        "ἂ",
        "ἃ",
        "ἄ",
        "ἅ",
        "ἆ",
        "ἇ",
        "ᾳ",
        "ᾀ",
        "ᾁ",
        "ᾴ",
        "ᾲ",
        "ᾷ",
        "ᾄ",
        "ᾅ",
        "ᾂ",
        "ᾃ",
        "ᾆ",
        "ᾇ",
      ],
      VK_B: ["β"],
      VK_C: ["χ", "ϲ"],
      VK_D: ["δ"],
      VK_E: ["ε", "ἐ", "ἑ", "ὲ", "έ", "ἒ", "ἓ", "ἔ", "ἕ"],
      VK_F: ["φ", "ϝ"],
      VK_G: ["γ"],
      VK_H: [
        "η",
        "ἠ",
        "ἡ",
        "ὴ",
        "ή",
        "ῆ",
        "ἢ",
        "ἣ",
        "ἤ",
        "ἥ",
        "ἦ",
        "ἧ",
        "ῃ",
        "ᾐ",
        "ᾑ",
        "ῄ",
        "ῂ",
        "ῇ",
        "ᾔ",
        "ᾕ",
        "ᾒ",
        "ᾓ",
        "ᾖ",
        "ᾗ",
      ],
      VK_I: ["ι", "ἰ", "ἱ", "ὶ", "ί", "ῖ", "ῑ", "ῐ", "ἲ", "ἳ", "ἴ", "ἵ", "ἶ", "ἷ", "ϊ", "ΐ", "ῒ", "ῗ"],
      VK_K: ["κ"],
      VK_L: ["λ"],
      VK_M: ["μ"],
      VK_N: ["ν"],
      VK_O: ["ο", "ὀ", "ὁ", "ὸ", "ό", "ὂ", "ὃ", "ὄ", "ὅ"],
      VK_P: ["π", "φ", "ψ", "ρ"],
      VK_Q: ["ϙ", "ϟ"],
      VK_R: ["ρ", "ῤ", "ῥ"],
      VK_S: ["σ", "ς", "ϛ", "ϲ", "ϡ"],
      VK_T: ["τ", "θ", "ϑ"],
      VK_U: ["υ", "ὐ", "ὑ", "ὺ", "ύ", "ῦ", "ῡ", "ῠ", "ὒ", "ὓ", "ὔ", "ὕ", "ὖ", "ὗ", "ϋ", "ΰ", "ῢ", "ῧ"],
      VK_V: ["β", "ϝ"],
      VK_W: [
        "ω",
        "ὠ",
        "ὡ",
        "ὼ",
        "ώ",
        "ῶ",
        "ὢ",
        "ὣ",
        "ὤ",
        "ὥ",
        "ὦ",
        "ὧ",
        "ῳ",
        "ᾠ",
        "ᾡ",
        "ῴ",
        "ῲ",
        "ῷ",
        "ᾤ",
        "ᾥ",
        "ᾢ",
        "ᾣ",
        "ᾦ",
        "ᾧ",
      ],
      VK_X: ["ξ", "χ"],
      VK_Y: ["υ", "ὐ", "ὑ", "ὺ", "ύ", "ῦ", "ῡ", "ῠ", "ὒ", "ὓ", "ὔ", "ὕ", "ὖ", "ὗ", "ϋ", "ΰ", "ῢ", "ῧ"],
      VK_Z: ["ζ"],
      VK_COMMA: ["“", "”", "‘", "’", "\u037e", "`", "´"],
      VK_PERIOD: ["·"],
    },
  },

  {
    id: "HR",
    name: "Croatian",
    group: "Language",
    characters: {
      VK_C: ["ć", "č"],
      VK_D: ["đ"],
      VK_E: ["€"],
      VK_S: ["š"],
      VK_Z: ["ž"],
      VK_COMMA: ["„", "“", "»", "«"],
    },
  },

  {
    id: "HE",
    name: "Hebrew",
    group: "Language",
    characters: {
      VK_A: ["\uFB2B", "\uFB2A", "\u05b0"],
      VK_B: ["׆"],
      VK_E: ["\u05b8", "\u05b3", "\u05bb"],
      VK_G: ["ױ"],
      VK_H: ["\u05F2", "\uFB1F", "\u05EF", "\u05b4"],
      VK_M: ["\u05b5"],
      VK_N: ["₪"],
      VK_P: ["\u05b7", "\u05b2"],
      VK_S: ["\u05bc"],
      VK_T: ["ﭏ"],
      VK_U: ["\uFB4B", "\uFB35", "\u05F0", "\u05b9"],
      VK_X: ["\u05b6", "\u05b1"],
      VK_Y: ["ױ"],
      VK_COMMA: ["”", "’", "'", "״", "׳"],
      VK_PERIOD: ["\u05ab", "\u05bd", "\u05bf"],
      VK_MINUS: ["־"],
    },
  },

  {
    id: "HU",
    name: "Hungarian",
    group: "Language",
    characters: {
      VK_A: ["á"],
      VK_E: ["é"],
      VK_I: ["í"],
      VK_O: ["ó", "ő", "ö"],
      VK_U: ["ú", "ű", "ü"],
      VK_Y: ["ÿ", "ý"],
      VK_COMMA: ["„", "”", "»", "«"],
    },
  },

  {
    id: "IS",
    name: "Icelandic",
    group: "Language",
    characters: {
      VK_A: ["á", "æ"],
      VK_D: ["ð"],
      VK_E: ["é"],
      VK_I: ["í"],
      VK_O: ["ó", "ö"],
      VK_U: ["ú"],
      VK_Y: ["ý"],
      VK_T: ["þ"],
      VK_COMMA: ["„", "“", "‚", "‘"],
    },
  },

  // International Phonetic Alphabet. This is a "special" language group as it's not
  // a spoken language, but rather a set of symbols used across languages.
  {
    id: "IPA",
    name: "IPA",
    group: "Special",
    characters: {
      VK_A: ["ɑ", "æ", "ɒ", "ɐ"],
      VK_B: ["β", "ʙ", "ɓ", "ʘ"],
      VK_C: ["ç", "χ", "ǂ"],
      VK_D: ["ð", "ɗ", "ɖ", "ǀ"],
      VK_E: ["ə", "ɛ", "ɚ", "ɘ", "ɜ", "ɵ", "ɞ", "æ", "œ"],
      VK_F: ["ɸ"],
      VK_G: ["ɡ", "ɣ", "ɢ", "ɠ", "ʛ"],
      VK_H: ["ɦ", "ħ", "ɥ", "ʜ", "ɧ", "ʱ"],
      VK_I: ["ɪ", "ɨ"],
      VK_J: ["ɟ", "ʝ", "ʄ"],
      VK_L: ["ɫ", "ʎ", "ɬ", "ɮ", "ɭ", "ʟ", "ɺ", "ꞎ", "ǁ"],
      VK_M: ["ɱ"],
      VK_N: ["ŋ", "ɲ", "ɳ", "ɴ"],
      VK_O: ["ɔ", "ø", "œ", "ɤ", "ɶ", "ʘ"],
      VK_R: ["ɹ", "ɾ", "ʁ", "ʀ", "ɻ", "ɽ"],
      VK_S: ["ʃ", "ɕ", "ʂ"],
      VK_T: ["θ", "ʈ", "ǃ"],
      VK_U: ["ʊ", "ʉ"],
      VK_V: ["ʌ", "ʋ", "ⱱ"],
      VK_W: ["ʍ", "ɯ", "ɰ"],
      VK_X: ["χ"],
      VK_Y: ["ʎ", "ʏ"],
      VK_Z: ["ʒ", "ʐ", "ʑ"],
      VK_COMMA: ["ʔ", "ʕ", "ʡ", "ʢ"],
      VK_PERIOD: ["ˈ", "ˌ", "ː", "ʼ", "\u031D", "\u0325", "\u031A", "\u0361", "\u035C"],
      VK_SLASH_: ["ʔ"],
    },
  },

  {
    id: "IT",
    name: "Italian",
    group: "Language",
    characters: {
      VK_A: ["à"],
      VK_E: ["è", "é", "ə", "€"],
      VK_I: ["ì", "í"],
      VK_O: ["ò", "ó"],
      VK_U: ["ù", "ú"],
      VK_COMMA: ["«", "»", "“", "”", "‘", "’"],
    },
  },

  {
    id: "KU",
    name: "Kurdish",
    group: "Language",
    characters: {
      VK_C: ["ç"],
      VK_E: ["ê", "€"],
      VK_I: ["î"],
      VK_O: ["ö", "ô"],
      VK_L: ["ł"],
      VK_N: ["ň"],
      VK_R: ["ř"],
      VK_S: ["ş"],
      VK_U: ["û", "ü"],
      VK_COMMA: ["«", "»", "“", "”"],
    },
  },

  {
    id: "LT",
    name: "Lithuanian",
    group: "Language",
    characters: {
      VK_A: ["ą"],
      VK_C: ["č"],
      VK_E: ["ę", "ė", "€"],
      VK_I: ["į"],
      VK_S: ["š"],
      VK_U: ["ų", "ū"],
      VK_Z: ["ž"],
      VK_COMMA: ["„", "“", "‚", "‘"],
    },
  },

  {
    id: "MK",
    name: "Macedonian",
    group: "Language",
    characters: {
      VK_E: ["ѐ"],
      VK_I: ["ѝ"],
      VK_COMMA: ["„", "“", "’", "‘"],
    },
  },

  {
    id: "MT",
    name: "Maltese",
    group: "Language",
    characters: {
      VK_A: ["à"],
      VK_C: ["ċ"],
      VK_E: ["è", "€"],
      VK_G: ["ġ"],
      VK_H: ["ħ"],
      VK_I: ["ì"],
      VK_O: ["ò"],
      VK_U: ["ù"],
      VK_Z: ["ż"],
    },
  },

  {
    id: "MI",
    name: "Maori",
    group: "Language",
    characters: {
      VK_A: ["ā"],
      VK_E: ["ē"],
      VK_I: ["ī"],
      VK_O: ["ō"],
      VK_S: ["$"],
      VK_U: ["ū"],
      VK_COMMA: ["“", "”", "‘", "’"],
    },
  },

  {
    id: "NL",
    name: "Dutch",
    group: "Language",
    characters: {
      VK_A: ["á", "à", "ä"],
      VK_C: ["ç"],
      VK_E: ["é", "è", "ë", "ê", "€"],
      VK_I: ["í", "ï", "î"],
      VK_N: ["ñ"],
      VK_O: ["ó", "ö", "ô"],
      VK_U: ["ú", "ü", "û"],
      VK_COMMA: ["“", "„", "”", "‘", ",", "’"],
    },
  },

  {
    id: "NO",
    name: "Norwegian",
    group: "Language",
    characters: {
      VK_A: ["å", "æ"],
      VK_E: ["€", "é"],
      VK_O: ["ø"],
      VK_S: ["$"],
      VK_COMMA: ["«", "»", ",", "‘", "’", "„", "“"],
    },
  },

  {
    id: "PI",
    name: "Pinyin",
    group: "Language",
    characters: {
      VK_1: ["\u0304", "ˉ"],
      VK_2: ["\u0301", "ˊ"],
      VK_3: ["\u030c", "ˇ"],
      VK_4: ["\u0300", "ˋ"],
      VK_5: ["·"],
      VK_A: ["ā", "á", "ǎ", "à", "ɑ", "ɑ\u0304", "ɑ\u0301", "ɑ\u030c", "ɑ\u0300"],
      VK_C: ["ĉ"],
      VK_E: ["ē", "é", "ě", "è", "ê", "ê\u0304", "ế", "ê\u030c", "ề"],
      VK_I: ["ī", "í", "ǐ", "ì"],
      VK_M: ["m\u0304", "ḿ", "m\u030c", "m\u0300"],
      VK_N: ["n\u0304", "ń", "ň", "ǹ", "ŋ", "ŋ\u0304", "ŋ\u0301", "ŋ\u030c", "ŋ\u0300"],
      VK_O: ["ō", "ó", "ǒ", "ò"],
      VK_S: ["ŝ"],
      VK_U: ["ū", "ú", "ǔ", "ù", "ü", "ǖ", "ǘ", "ǚ", "ǜ"],
      VK_V: ["ü", "ǖ", "ǘ", "ǚ", "ǜ"],
      VK_Y: ["¥"],
      VK_Z: ["ẑ"],
      VK_COMMA: ["“", "”", "‘", "’", "「", "」", "『", "』"],
    },
  },

  // Proto-Indo-European. This is a "special" language group as it's not a spoken
  // language, but rather a reconstructed ancestor of many languages.
  {
    id: "PIE",
    name: "Proto Indo European",
    group: "Special",
    characters: {
      VK_A: ["ā"],
      VK_E: ["ē"],
      VK_O: ["ō"],
      VK_K: ["ḱ"],
      VK_G: ["ǵ"],
      VK_R: ["r̥"],
      VK_L: ["l̥"],
      VK_M: ["m̥"],
      VK_N: ["n̥"],
    },
  },

  {
    id: "PL",
    name: "Polish",
    group: "Language",
    characters: {
      VK_A: ["ą"],
      VK_C: ["ć"],
      VK_E: ["ę", "€"],
      VK_L: ["ł"],
      VK_N: ["ń"],
      VK_O: ["ó"],
      VK_S: ["ś"],
      VK_Z: ["ż", "ź"],
      VK_COMMA: ["„", "”", "‘", "’", "»", "«"],
    },
  },

  {
    id: "PT",
    name: "Portuguese",
    group: "Language",
    characters: {
      VK_A: ["á", "à", "â", "ã", "ª"],
      VK_C: ["ç"],
      VK_E: ["é", "ê", "€"],
      VK_I: ["í"],
      VK_O: ["ô", "ó", "õ", "º"],
      VK_S: ["$"],
      VK_U: ["ú"],
      VK_COMMA: ["“", "”", "‘", "’", "«", "»"],
    },
  },

  // This language set covers both Pitjantjatjara and Yankunytjatjara dialects
  {
    id: "PJT",
    name: "Pitjantjatjara/Yankunytjatjara",
    group: "Language",
    characters: {
      VK_L: ["ḻ"],
      VK_N: ["ṉ"],
      VK_R: ["ṟ"],
      VK_T: ["ṯ"],
    },
  },

  {
    id: "RO",
    name: "Romanian",
    group: "Language",
    characters: {
      VK_A: ["ă", "â"],
      VK_I: ["î"],
      VK_S: ["ș"],
      VK_T: ["ț"],
      VK_COMMA: ["„", "”", "«", "»"],
    },
  },

  // Middle Eastern Romanization. This is a "special" language group as it's not a
  // spoken language, but rather a set of characters used to romanize various Middle
  // Eastern languages.
  {
    id: "ROM",
    name: "Middle Eastern Romanization",
    group: "Special",
    characters: {
      VK_A: ["á", "â", "ă", "ā"],
      VK_B: ["ḇ"],
      VK_C: ["č", "ç"],
      VK_D: ["ḑ", "ḍ", "ḏ", "ḏ\u0323"],
      VK_E: ["ê", "ě", "ĕ", "ē", "é", "ə"],
      VK_G: ["ġ", "ǧ", "ğ", "ḡ", "g\u0303", "g\u0331"],
      VK_H: ["ḧ", "ḩ", "ḥ", "ḫ", "h\u0331"],
      VK_I: ["í", "ı", "î", "ī", "ı\u0307\u0304"],
      VK_J: ["ǰ", "j\u0331"],
      VK_K: ["ḳ", "ḵ"],
      VK_L: ["ł"],
      VK_N: ["ⁿ", "ñ"],
      VK_O: ["ó", "ô", "ö", "ŏ", "ō", "ȫ"],
      VK_P: ["p\u0304"],
      VK_R: ["ṙ", "ṛ"],
      VK_S: ["ś", "š", "ş", "ṣ", "s\u0331", "ṣ\u0304"],
      VK_T: ["ẗ", "ţ", "ṭ", "ṯ"],
      VK_U: ["ú", "û", "ü", "ū", "ǖ"],
      VK_V: ["v\u0307", "ṿ", "ᵛ"],
      VK_Y: ["\u0300y"],
      VK_Z: ["ż", "ž", "z\u0304", "z\u0327", "ẓ", "z\u0324", "ẕ"],
      VK_PERIOD: ["’", "ʾ", "ʿ", "′", "…"],
    },
  },

  {
    id: "SK",
    name: "Slovak",
    group: "Language",
    characters: {
      VK_A: ["á", "ä"],
      VK_C: ["č"],
      VK_D: ["ď"],
      VK_E: ["é", "€"],
      VK_I: ["í"],
      VK_L: ["ľ", "ĺ"],
      VK_N: ["ň"],
      VK_O: ["ó", "ô"],
      VK_R: ["ŕ"],
      VK_S: ["š"],
      VK_T: ["ť"],
      VK_U: ["ú"],
      VK_Y: ["ý"],
      VK_Z: ["ž"],
      VK_COMMA: ["„", "“", "‚", "‘", "»", "«", "›", "‹"],
    },
  },

  {
    id: "SL",
    name: "Slovenian",
    group: "Language",
    characters: {
      VK_C: ["č", "ć"],
      VK_E: ["€"],
      VK_S: ["š"],
      VK_Z: ["ž"],
      VK_COMMA: ["„", "“", "»", "«"],
    },
  },

  {
    id: "SP",
    name: "Spanish",
    group: "Language",
    characters: {
      VK_1: ["¡"],
      VK_A: ["á"],
      VK_E: ["é", "€"],
      VK_H: ["ḥ"],
      VK_I: ["í"],
      VK_L: ["ḷ"],
      VK_N: ["ñ"],
      VK_O: ["ó"],
      VK_U: ["ú", "ü"],
      VK_COMMA: ["¿", "?", "¡", "!", "«", "»", "“", "”", "‘", "’"],
      VK_SLASH_: ["¿"],
    },
  },

  {
    id: "SR",
    name: "Serbian",
    group: "Language",
    characters: {
      VK_C: ["ć", "č"],
      VK_D: ["đ"],
      VK_S: ["š"],
      VK_Z: ["ž"],
      VK_COMMA: ["„", "“", "‚", "’", "»", "«", "›", "‹"],
    },
  },

  {
    id: "SR_CYRL",
    name: "Serbian Cyrillic",
    group: "Language",
    characters: {
      VK_D: ["ђ", "џ"],
      VK_L: ["љ"],
      VK_N: ["њ"],
      VK_C: ["ћ"],
    },
  },

  {
    id: "SV",
    name: "Swedish",
    group: "Language",
    characters: {
      VK_A: ["å", "ä"],
      VK_E: ["é"],
      VK_O: ["ö"],
      VK_COMMA: ["”", "’", "»", "«"],
    },
  },

  {
    id: "TK",
    name: "Turkish",
    group: "Language",
    characters: {
      VK_A: ["â"],
      VK_C: ["ç"],
      VK_E: ["ë", "€"],
      VK_G: ["ğ"],
      VK_I: ["ı", "İ", "î"],
      VK_O: ["ö", "ô"],
      VK_S: ["ş"],
      VK_T: ["₺"],
      VK_U: ["ü", "û"],
      VK_COMMA: ["“", "”", "‘", "’", "«", "»", "‹", "›"],
    },
  },

  {
    id: "VI",
    name: "Vietnamese",
    group: "Language",
    characters: {
      VK_A: ["à", "ả", "ã", "á", "ạ", "ă", "ằ", "ẳ", "ẵ", "ắ", "ặ", "â", "ầ", "ẩ", "ẫ", "ấ", "ậ"],
      VK_D: ["đ", "₫"],
      VK_E: ["è", "ẻ", "ẽ", "é", "ẹ", "ê", "ề", "ể", "ễ", "ế", "ệ"],
      VK_I: ["ì", "ỉ", "ĩ", "í", "ị"],
      VK_O: ["ò", "ỏ", "õ", "ó", "ọ", "ô", "ồ", "ổ", "ỗ", "ố", "ộ", "ơ", "ờ", "ở", "ỡ", "ớ", "ợ"],
      VK_U: ["ù", "ủ", "ũ", "ú", "ụ", "ư", "ừ", "ử", "ữ", "ứ", "ự"],
      VK_Y: ["ỳ", "ỷ", "ỹ", "ý", "ỵ"],
    },
  },
];

/** Order in which character sets appear in the popup (`CharacterMappings.DisplayOrder`). */
export const DISPLAY_ORDER: readonly CharacterSetId[] = [
  // Spoken languages.
  "BE",
  "BE_CYRL",
  "BG",
  "CA",
  "CRH",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EL",
  "EPO",
  "EST",
  "FI",
  "FR",
  "GA",
  "GD",
  "HE",
  "HR",
  "HU",
  "IS",
  "IT",
  "KU",
  "LT",
  "MI",
  "MK",
  "MT",
  "NL",
  "NO",
  "PI",
  "PJT",
  "PL",
  "PT",
  "RO",
  "SK",
  "SL",
  "SP",
  "SR",
  "SR_CYRL",
  "SV",
  "TK",
  "VI",

  // Symbols, non-spoken languages, and non-language-specific characters.
  "CUR",
  "GRC",
  "IPA",
  "PIE",
  "ROM",
  "SPECIAL",
];

/** Order in which character set groups appear in the popup (`CharacterMappings.GroupDisplayOrder`). */
const GROUP_DISPLAY_ORDER: readonly CharacterSetGroup[] = ["UserDefined", "Language", "Special"];

const groupRank = new Map<CharacterSetGroup, number>(GROUP_DISPLAY_ORDER.map((group, index) => [group, index]));
const displayRank = new Map<CharacterSetId, number>(DISPLAY_ORDER.map((id, index) => [id, index]));

function orderedSets(selected: "ALL" | readonly CharacterSetId[]): readonly CharacterSet[] {
  const ids = selected === "ALL" ? DISPLAY_ORDER : selected;
  return CHARACTER_SETS.filter((set) => ids.includes(set.id)).sort(
    (a, b) =>
      (groupRank.get(a.group) ?? Number.MAX_SAFE_INTEGER) - (groupRank.get(b.group) ?? Number.MAX_SAFE_INTEGER) ||
      (displayRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (displayRank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
}

/** PowerToys' `PowerAccent.ToUpper`, applied per character. Returns `null` when the character is dropped. */
function toUpperChar(char: string): string | null {
  switch (char) {
    case "ß":
      return "ẞ";
    case "ǰ":
      return "J\u030c";
    case "ı\u0307\u0304":
      return "İ\u0304";
    case "ı":
      return "İ";
    case "ᵛ":
      return "ⱽ";
    case "ⁿ":
      return "ᴺ";
    case "ϑ":
      return null;
    default:
      return char.toUpperCase();
  }
}

/**
 * Returns the popup options for a base key: characters of the selected sets, ordered by
 * group display order then set display order, deduplicated on first occurrence (mirroring
 * `CharacterMappings.GetCharacters`). When `uppercase` is set, PowerToys' `ToUpper` rules
 * are applied afterwards; characters that collapse to the same uppercase form are merged so
 * each option appears once.
 */
export function getCharacterEntries(
  key: LetterKey,
  selected: "ALL" | readonly CharacterSetId[],
  uppercase: boolean,
): CharacterEntry[] {
  const byChar = new Map<string, CharacterEntry>();
  for (const set of orderedSets(selected)) {
    for (const char of set.characters[key] ?? []) {
      const existing = byChar.get(char);
      if (existing) {
        if (!existing.sets.includes(set.name)) {
          existing.sets.push(set.name);
        }
      } else {
        byChar.set(char, { char, code: formatCodePoints(char), sets: [set.name] });
      }
    }
  }

  if (!uppercase) {
    return [...byChar.values()];
  }

  const uppercased = new Map<string, CharacterEntry>();
  for (const entry of byChar.values()) {
    const upper = toUpperChar(entry.char);
    if (upper === null) {
      continue;
    }
    const existing = uppercased.get(upper);
    if (existing) {
      for (const name of entry.sets) {
        if (!existing.sets.includes(name)) {
          existing.sets.push(name);
        }
      }
    } else {
      uppercased.set(upper, { char: upper, code: formatCodePoints(upper), sets: [...entry.sets] });
    }
  }
  return [...uppercased.values()];
}

/** Every base key used by at least one character set. */
const ALL_KEYS: readonly LetterKey[] = [
  ...new Set(CHARACTER_SETS.flatMap((set) => Object.keys(set.characters) as LetterKey[])),
];

/**
 * Returns every character the selected sets can produce, including uppercased variants, for
 * browsing and searching. Characters are deduplicated across keys and cases; the caller
 * decides the display order.
 */
export function getAllCharacterEntries(selected: "ALL" | readonly CharacterSetId[]): CharacterEntry[] {
  const byChar = new Map<string, CharacterEntry>();
  for (const key of ALL_KEYS) {
    for (const uppercase of [false, true]) {
      for (const entry of getCharacterEntries(key, selected, uppercase)) {
        const existing = byChar.get(entry.char);
        if (existing) {
          for (const name of entry.sets) {
            if (!existing.sets.includes(name)) {
              existing.sets.push(name);
            }
          }
        } else {
          byChar.set(entry.char, { char: entry.char, code: entry.code, sets: [...entry.sets] });
        }
      }
    }
  }
  return [...byChar.values()];
}

/** Formats a character as its code points, e.g. `U+00E1` or `U+006D U+0304`. */
export function formatCodePoints(char: string): string {
  return Array.from(
    char,
    (codePoint) => `U+${(codePoint.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`,
  ).join(" ");
}

// Maps a typed character to its `LetterKey`, the way PowerToys maps physical keys:
// digits and letters map to themselves, and punctuation maps to the US-layout key that
// produces it (shifted symbols map to the same key as their unshifted partner).
const KEY_BY_CHAR: Readonly<Record<string, LetterKey>> = buildKeyMap();

function buildKeyMap(): Record<string, LetterKey> {
  const map: Record<string, LetterKey> = {};
  for (let i = 0; i <= 9; i++) {
    map[String(i)] = `VK_${i}` as LetterKey;
  }
  for (let i = 0; i < 26; i++) {
    const upper = String.fromCharCode(65 + i);
    map[upper] = `VK_${upper}` as string as LetterKey;
    map[upper.toLowerCase()] = `VK_${upper}` as string as LetterKey;
  }
  Object.assign(map, {
    "!": "VK_1",
    "@": "VK_2",
    "#": "VK_3",
    $: "VK_4",
    "%": "VK_5",
    "^": "VK_6",
    "&": "VK_7",
    "(": "VK_9",
    ")": "VK_0",
    "*": "VK_MULTIPLY_",
    ",": "VK_COMMA",
    "<": "VK_COMMA",
    ".": "VK_PERIOD",
    ">": "VK_PERIOD",
    "-": "VK_MINUS",
    _: "VK_MINUS",
    "/": "VK_SLASH_",
    "?": "VK_SLASH_",
    "+": "VK_PLUS",
    "=": "VK_PLUS",
    "\\": "VK_BACKSLASH",
    "|": "VK_BACKSLASH",
    "`": "VK_BACKSLASH",
    "~": "VK_BACKSLASH",
  } satisfies Record<string, LetterKey>);
  return map;
}

// Symbols produced with Shift held; PowerToys uppercases the popup while Shift is down.
const SHIFTED_CHARS = new Set(["!", "@", "#", "$", "%", "^", "&", "(", ")", "*", "_", "+", "<", ">", "?", "|", "~"]);

export interface ParsedInput {
  key: LetterKey;
  uppercase: boolean;
}

/**
 * Parses the search bar text into a base key. The last code point wins, so typing
 * another character simply replaces the previous one. Returns `null` when the text
 * is empty or has no Quick Accent key.
 */
export function parseInput(text: string): ParsedInput | null {
  const codePoints = Array.from(text.trim());
  if (codePoints.length === 0) {
    return null;
  }
  const char = codePoints[codePoints.length - 1];
  const key = KEY_BY_CHAR[char];
  if (!key) {
    return null;
  }
  return { key, uppercase: char !== char.toLowerCase() || SHIFTED_CHARS.has(char) };
}
