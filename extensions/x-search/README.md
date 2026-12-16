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

Mention `@x-search` and describe the posts or accounts you want to search. X Search writes the search query for you and opens it in your browser.

- `@x-search posts from Raycast about AI extensions`
- `@x-search latest posts with #photography, no replies`
- `@x-search posts mentioning @NASA with at least 100 likes since December 1`
- `@x-search set up an advanced search for posts from raycast about AI extensions`

Ask for Advanced Search when you want to edit the fields before opening the results, and the form will come up filled in the Advanced Search command. Keep in mind that in Quick AI this will replace the chat window with the Advanced Search form.

To get the search link without opening anything, add "give me the link inline".

## Preferences

- Preferred Tab: Top or Latest. Searches open in this tab unless you pick another in Advanced Search or ask Raycast AI for another.
- Preferred Browser: the browser that opens your searches. Leave it empty to use your system browser.
