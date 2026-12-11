# Claude Usage Changelog

## [Initial Version] - {PR_MERGE_DATE}

- Claude Usage widget: 5-hour and 7-day limits as rings, with time until reset. Model-specific limits are named from the server's own labels
- Reads Claude Code's saved usage first and falls back to it when the API is rate-limiting
- Claude Weekly Breakdown widget: weekly usage split by Claude Code, chats and Cowork
