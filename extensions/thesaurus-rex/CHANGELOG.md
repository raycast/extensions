# Thesaurus Rex Changelog

## [Fix Dictionary Download] - {PR_MERGE_DATE}

- Download Open English WordNet from its GitHub release, since en-word.net stopped responding and the download hung at 0 MB.
- Pressing Download again while a download runs joins it instead of failing.

## [Initial Version] - 2026-08-23

- Look up definitions, synonyms, antonyms, examples and pronunciation for any word, and copy or paste a result.
- Fully offline: Open English WordNet 2024 is downloaded once on request and stored as a local SQLite database, so no lookup leaves the Mac.
- Dedicated Search Synonyms, Search Antonyms and Define Word commands, plus Manage Dictionaries to install or delete the data.
- ⌘D detail pane, inflected-form fallback, and synonyms ranked by how many senses they share with the word.
