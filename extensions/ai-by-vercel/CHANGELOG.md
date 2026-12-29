# AI by Vercel Changelog

## [Credit Widgets and AI Tools] - {PR_MERGE_DATE}

- Add separate **Token Pass** and **AI Gateway Credits** widgets with manual refresh and links to the dashboard.
- Show monthly and five-hour usage together in Token Pass, including on narrow cards.
- Use **Ask AI by Vercel** to check usage, find models, ask one model or compare answers from several models.
- Rename the commands to **Ask Question**, **Compare AI Models** and **Refresh AI Models**, keeping their existing IDs.
- Refresh the Store screenshots to show model comparison, reasoning effort and follow-up questions.

## [Dynamic Token Pass Models and Reasoning Effort] - 2026-12-28

- Discover the team's Token Pass models during Raycast background refresh and share them with both Ask commands.
- Register **(Vercel)** and **(Vercel Token Pass)** separately. The ordinary entry keeps Gateway defaults. The subscription entry always restricts routing to Token Pass.
- Existing ordinary model selections keep their IDs. If you used **Use Token Pass only**, run **Refresh Vercel AI Models** and reselect the **(Vercel Token Pass)** entry in Raycast AI after upgrading.
- Choose a model's supported reasoning effort in Raycast AI, Ask, and Compare. Start with **High** when supported.
- Vercel models in Raycast AI now retry temporary failures up to twice before output begins, matching Ask and Compare.
- Rename **AI Model** to **Pinned Models**. List model IDs in extension preferences to show them first in Ask and Compare when using the full catalog.

## [Token Pass] - 2026-12-20

- Identify Vercel models and Token Pass eligibility in the Raycast AI model picker.
- Restrict Raycast AI and both Ask commands to Vercel Token Pass models with the optional **Use Token Pass only** setting.
- Reload the model picker with **Refresh Vercel AI Models**.

## [Raycast Model Provider] - 2026-09-24

- Use available models directly in Raycast AI with streaming, conversation history, and supported model capabilities.

## [Initial Version] - 2025-11-11
