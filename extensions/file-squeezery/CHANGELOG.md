# File Squeezery Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Check File detects the format from the file's leading bytes (not its name) and sends the exact size.
- Check File reads only the start of the file instead of loading all of it.
- Upload limits still load for other platforms if one platform fails.
