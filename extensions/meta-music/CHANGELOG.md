# Meta Music Changelog

## [Edit FLAC, M4A, Ogg, Opus and WAV tags] - {PR_MERGE_DATE}

- Edit the tags of FLAC, M4A, Ogg, Opus and WAV files as well as MP3; tags are read and written with music-metadata instead of node-id3.
- Fix editing a FLAC or M4A file: the changes were stored in an extra ID3 tag which players ignore, and an M4A file could no longer be played.
- Fix the success message shown when saving the tags failed.
- Fix the list showing the old tags of a file after its tags were saved; the tags, size and modification date are read again.
- Only the edited fields are written, so a field holding several values, such as two genres, is kept as it is.
- Album artists, genres and composers are separated by semicolons, so a name such as AC/DC stays one value.
- Editing the comment keeps the other comments of the file and the comment's language.
- Editing a FLAC file which another tag editor gave an ID3 tag moves that tag into the FLAC tags.
- MP3 tags are saved as ID3v2.4; an older ID3v2.2 or ID3v2.3 tag is upgraded with all its fields, and a stale ID3v1 tag is removed.

## [Add Get Finder Selection] - 2025-09-07

Added also the tool for update ID3 tags via A

## [Initial Version] - 2024-03-01
