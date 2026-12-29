# Data attributions

The word list in this folder (`data/lexicon.generated.ts`) is derived from the sources below and is
licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). If you ship it, keep these
credits and share changes to the word list under the same license. The code is MIT.

- Word frequencies from [wordfreq](https://github.com/rspeer/wordfreq) by Robyn Speer, CC BY-SA 4.0.
  wordfreq compiles data from sources including Wikipedia, OpenSubtitles (via OPUS), Google Books
  Ngrams and others listed in its NOTICE.md.
- Word counts from [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave,
  CC BY-SA 4.0, built from the OpenSubtitles 2018 corpus (https://www.opensubtitles.org, via OPUS).
- Word counts derived from the [Egyptian Arabic Wikipedia](https://arz.wikipedia.org) by its
  contributors, CC BY-SA 4.0.
- Names from [Wikidata](https://www.wikidata.org), CC0 1.0.

Changes: harakat and tatweel removed, words filtered, counts converted to zipf values and capped,
and the sources merged into one Egyptian and one MSA value per word. Names and places were taken
from English and Arabic labels, reduced to single words, filtered, and given zipf values.
