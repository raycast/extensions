# X Search Changelog

## [Build X Search Link AI Tool] - {PR_MERGE_DATE}

- Mention `@x-search` and describe the posts you want. X Search writes the search query and its search link, then opens it on x.com, opens Advanced Search filled in so you can edit it, or gives only the link. Raycast may ask before it opens x.com. It does not read posts. If the preferred browser or Advanced Search doesn't open, Raycast AI names which one failed and gives the search link and the search query. If you don't say which posts you want, Raycast AI asks instead of guessing.
- Copy Query is now Copy Search Query, and Minimum likes matches the other minimum fields. A minimum count too large for X to read now asks for a whole number.
- Advanced Search from the AI tool reports a date before 2006-01-01 or after today.

## [Past Dates Only] - 2026-12-09

- Advanced Search: set today as the max date for the From and To inputs. Dates in the future are no longer allowed, so suggestions such as "Tomorrow" or "in 1 week" won't be displayed.

## [Initial Version] - 2026-12-08

- Run Advanced Search to search X posts by words, language, accounts, replies, links, engagement, and dates, and open the search on x.com in any results tab.
- Run Quick Search to type a search query as you would in X's search box and open it on x.com.
- Set a Preferred Tab and a Preferred Browser in the extension preferences.
