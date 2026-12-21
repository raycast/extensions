# Bookface Changelog

## [Strict Redaction hides emails in logs] - {PR_MERGE_DATE}

- Debug logs no longer hide email addresses unless **Strict Redaction** is on. With it on, they are hidden everywhere, including inside links, and the preference's label now says so.
- Names and titles with brackets, parentheses, underscores, or asterisks now show as written instead of as math or emphasis.
- **Copy as Markdown** is now **Copy Markdown Link**, which says what it copies.

## [Search by type and in-Raycast navigation] - 2026-12-14

- **Search YC** takes two optional arguments: a query, and a type to search (for example, People or YC Companies).
- Picking a type in the dropdown now searches that type, with every match loading as you scroll (for example, all 1,194 YC companies matching "fintech"). **All** still shows the top 10, grouped by type. Added **YC Staff**.
- Press Enter to open a company, person, or post inside Raycast. From there, actions such as **View Ryan Hoover** move to related founders, companies, and authors; **Open on Bookface** is still one shortcut away.
- The sidebar no longer repeats the same facts in its text and its details, and no longer shows "Unspecified" placeholders.
- A post's **Author** and a company's or founder's **Partner** in the details panel open that person inside Raycast, and each partner gets a **View** action (for example, **View Gustaf**). Founders listed on a company and companies listed on a profile link to Bookface.
- Company status is a colored tag (Active, Inactive, Acquired, Public), including in **YC Account**.
- **Show Sidebar** / **Hide Sidebar** (⌘⇧D) replaces Toggle Sidebar, and remembers your choice.
- **Hide Details** (⌘⇧Y) clears the details rows from the sidebar so a post or article gets the whole sidebar. It's remembered for each kind of record.
- A search made only of exclusions (`-stripe`) says so in the list header, since Bookface reads a leading `-` as NOT and returns nearly everything else.
- **Clear All Recents** asks before deleting your recent searches or questions.
- Shows "Searching Bookface…" while results load, instead of "No Results".
- Debug Logging now includes the CLI's response (truncated, with sensitive values redacted).
- CSV export now saves every match, as sequential files of up to 1,000 rows each (`yc-fintech-yc-companies-2026-12-08-143205-part-1.csv`, …), with a live row counter. Before, it saved only the first 10 rows. **Copy as CSV** copies the first 1,000 rows.
- Exported and copied CSVs prefix a `'` to any cell a spreadsheet would run as a formula (one starting with `=`, `+`, `-` or `@`).
- When an export finishes, its toast offers **Show in Finder** (⌘O) and **Copy Path** (⌃⌘C).
- **Export YC Companies** now leaves out non-YC companies; **Export Non-YC Companies** is available separately.
- Fewer rate-limit errors: a record already loaded opens with no new request, identical requests in flight are made once, and a short rate limit is waited out before any error shows. A longer one shows a **Rate Limited** screen with **Reload** first.
- A post, deal, or Startup Library article you open again shows everything earlier searches returned for it. For example, a post found under **All** still shows its top comment when you open it from **Posts**.
- Export waits out the server's rate limit and resumes on its own, instead of failing partway.
- Errors from YC CLI 0.0.32 now read as plain messages instead of raw JSON. A login that is missing a permission routes to the sign-in screen.
- Export is available for every type you can search by type: YC and Non-YC Companies, People (founders), Posts, Deals, and Startup Library.
- **YC Account** shows each company's status, whether you are a current or former founder, and links to the company on Bookface.
- Added a **Strict Redaction** preference that also hides URL query strings and fragments in logs.
- **Log out of YC** also clears the extension's saved results and recent searches and questions, and **YC Account** has a **Log out of YC** action.
- When you're logged out, Search YC says so as soon as it opens, with **Copy Login Command** first.
- After a login, logout or account switch made in a terminal, Search YC stops reusing the records it saved under the previous login.
- Updated to Raycast API 2.

## [New commands and YC CLI 0.0.14 support] - 2026-06-23

- Added a `Log out of YC` command that clears stored YC CLI credentials (with a confirmation prompt).
- Detect when the YC CLI is too old to run and route to an in-app **Update Required** screen that runs `yc update` for you, instead of failing with a raw error.
- Render Knowledge Base articles in search results (previously dropped silently).
- Show what the YC agent searched ("What the agent did") beneath each Ask answer.
- Export or copy the full set of search results for a selected type as CSV (`⌘⇧E` / `⌘⇧C`), reaching every match rather than just the displayed page.
- Fixed large searches (e.g. "stripe") returning no results — the CLI's output is now captured reliably regardless of size.
- Added a **Check Again** action to the signed-out screens so you can refresh after logging in, plus a Verbose Logging preference for diagnostics.

## [Initial Version] - 2026-06-08

- Added `Search YC` command — search Bookface across people, YC and non-YC companies, schools, posts, deals, employers, and Startup Library articles, with a type-filter dropdown and per-type secondary actions.
- Added `Ask YC` command — ask the YC agent questions and read the markdown response inline; recent questions are remembered for one-click reuse.
- Added `YC Account` command — show the currently logged-in Bookface user, including their YC companies and batches.
- Added an **Update YC CLI** action (⌘⇧U from any result) that runs `yc update` in place and reports the installed version.
- Wraps the [`yc` CLI](https://bookface.ycombinator.com/cli) for authentication and data access; includes guided empty states when the CLI is missing or the user is not logged in.
