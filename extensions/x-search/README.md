# X Search

Search posts on X from Raycast. Type your own search query or fill in Advanced Search, and the results will open on x.com in your browser.

X Search writes the search link and opens it in your browser. You do not need to connect an account or set an API key to use it. However, you might need to sign in to x.com in your browser to see the results.

## Quick Search

Type a search query the way you would in X's search box, then press Enter. Plain words work, for example `solar eclipse`, or use X's search operators, such as `"solar eclipse" min_faves:500 filter:media`.

## Advanced Search

Fill in any fields and search:

- Words: all of these words, an exact phrase, any of these words, none of these words, hashtags, and a language
- Accounts: posts from an account, in reply to an account, or mentioning one
- Filters: include, only, or leave out replies and posts with links
- Engagement: a minimum number of replies, likes, and reposts
- Dates: posts published from one day to another, both days included, from 2006-01-01 through today

To open another results tab (Top, Latest, People, Media, or Lists), choose it under the "Search in..." action. Other actions include "Copy Search Query", which copies the search query the form writes, and "Copy Search Link".

## Ask Raycast AI

In AI Chat or Quick AI, mention `@x-search` and describe the posts you want. Raycast AI fills in the search conditions, and X Search's Build X Search Link AI tool writes the search query and its search link, then opens it on x.com in your preferred browser. For example:

- `@x-search posts from raycast about AI extensions`
- `@x-search latest posts with #buildinpublic, no replies`
- `@x-search posts mentioning @vercel with at least 100 likes since December 1`

To edit the search before you open it, ask for Advanced Search. It opens with every field filled in, and nothing opens on x.com until you search. For example:

- `@x-search set up an advanced search for posts from raycast about AI extensions`

In Quick AI, Advanced Search replaces Quick AI; reopen Quick AI to see the reply. The fields stay as a draft.

To get the search link without opening anything, ask for the link inline. Raycast AI gives the search link and the search query in its reply. For example:

- `@x-search posts from raycast about AI extensions, give me the link inline`

Before it opens a search on x.com, depending on your Raycast tool permissions, Raycast may ask first and show the search query and results tab. Allow opens the search. If you deny it, the search doesn't open and Raycast AI gives no search link. To be asked again after choosing Always allow, remove the tool in Settings → AI → Tools → See Allow List.

When the AI tool builds a search, Raycast AI replies with the search link and the search query. If the preferred browser or Advanced Search doesn't open, the reply names which one failed. The AI tool does not read posts. It needs Raycast AI.

## Preferences

- Preferred Tab: Top or Latest. Searches open in this tab unless you pick another in Advanced Search or ask Raycast AI for another.
- Preferred Browser: the browser that opens your searches. Leave it empty to use your system browser.
