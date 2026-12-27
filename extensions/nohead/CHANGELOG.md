# Nohead Changelog

## [Videos] - {PR_MERGE_DATE}

- A video in a record's rich text has a link under it to play it with sound. On a Mac, an MP4, M4V or MOV of up to 20 MB plays in place, without sound; others, and those on Windows, show a frame of it.
- A video's details play it the same way.
- The asset grid and a video's details show its length, and @nohead knows it.
- A video that doesn't play in its details shows a frame at up to 1600 pixels wide, as an image does, and a video's thumbnail is a square crop.
- The asset grid shows a new video's picture a few seconds after its upload, without a refresh.
- A video's dimensions are left out where Nohead only knows those of its scaled-down picture.
- Copy Markdown of a video (MP4, M4V, MOV or WebM) writes `![…](…)`, as for an image: in a record form's rich text here, it becomes the video. Other files still copy as links.
- @nohead knows that rich text shows videos, and can put one in a record.
- Assets shows uploaded files only, no longer uploads that are unfinished or failed.

## [Record view, asset pickers and sign-out] - 2026-12-13

- Opening a record shows its title, then its text and fields together once they load, rather than plain text and IDs that change a moment later.
- A record form's asset fields offer only uploaded assets of the types the field takes, and @nohead finds only uploaded assets.
- A connection removed in Nohead signs you out: the next command opens sign-in.
- A form submitted twice quickly saves once, and a deleted record's schedule shows an error rather than none.

## [Initial Version] - 2026-12-08

- Sign in with your Nohead account, choosing the projects Raycast may use.
- Records: search a project's records, or browse a collection's latest, with details beside the list and when each is scheduled to publish or unpublish.
- Read a record: its rich text and every field, with lists, related records and assets as tags with their thumbnails.
- Copy a record's ID, JSON or link; publish or unpublish it, now or at a set time, or delete it, with Restore after a delete; edit it, or create one, in Nohead's editor, or in a form in Raycast.
- Assets: search a project's images and files as a grid, then paste or copy their URLs, Markdown or resized image URLs, edit alt text, or delete them.
- Upload Asset: upload the files selected in Finder on a Mac, a copied file, or files you pick.
- Raycast AI: mention @nohead to search and read records and assets, or create, change, publish, unpublish, schedule and delete records and upload files, confirming each change.
- Quicklinks to a collection's records, a new record in it, or a project's assets.
