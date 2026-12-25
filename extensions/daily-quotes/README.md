# Daily Quotes

See a quote and its author in Raycast Root Search. Open the full quote to copy it, save it to Favorites, or choose another. The extension includes 32 short excerpts and works offline.

## Run on your Mac

1. Install Raycast **2.16 or later** and Node.js **22.22.2 or later**.
2. In Terminal, open this folder and run:

   ```sh
   npm ci
   npm run dev
   ```

3. In Raycast, run **Manage Widgets** and add **Daily Quote**. Click the widget to open **Show Daily Quote**. If a smaller card clips a quote, widen it in **Manage Widgets**.

In **Show Daily Quote**, press Return to copy the quote and author together, **⌘R** for **New Quote**, or **⌘S** to add or remove a favorite. **Browse Favorite Quotes** opens the saved list. Use **⌘K** to see a command’s actions.

The quote follows your Mac’s calendar date. **New Quote** replaces the selection for the current day. The command displays the replacement immediately and the widget picks it up on its next refresh. Raycast schedules the widget to refresh every minute while hidden. Favorites stay in Raycast’s local storage and do not expire when the quote changes.

## Submit to the Raycast Store

1. Put your **Raycast account username** in the `author` field in `package.json`. Your Raycast username and GitHub username can be different.
2. Run `npm run build` and test the widget and both commands in Raycast. For Store screenshots, use Raycast’s **Capture Window** command with **Save to Metadata** enabled.
3. Initialize a Git repository in this folder if needed and commit the source, assets, and `package-lock.json`. Run `npm run publish` and authenticate with GitHub when prompted. The command opens a pull request in `raycast/extensions` for review. You can also fork that repository, place the extension in `extensions/daily-quotes`, and open the pull request yourself.
4. After the first pull request merges, update the source, record the change in `CHANGELOG.md` if desired, run the build again, and submit the update with `npm run publish`. Raycast updates users’ installed extensions automatically once the update is published.

[Raycast’s publishing guide](https://developers.raycast.com/basics/publish-an-extension) · [Store review guide](https://developers.raycast.com/basics/prepare-an-extension-for-store) · [Versioning guide](https://developers.raycast.com/information/versioning)

## Quote sources

Quotes are short excerpts or standard English renderings of public-domain texts. Initial capitalization and terminal punctuation sometimes follow the standalone excerpt. For fiction and drama, the author is credited and the line may be spoken by a character.

| Author | Works |
| --- | --- |
| Jane Austen | *Pride and Prejudice*, chapters 11 and 58. *Emma*, chapter 9. |
| Francis Bacon | *Meditationes Sacrae*, “Of Heresies”. *Essays*, “Of Studies”. |
| William Blake | “Auguries of Innocence”. |
| Lewis Carroll | *Alice’s Adventures in Wonderland*, “Alice’s Evidence”. |
| Daniel Defoe | *Robinson Crusoe*. |
| Charles Dickens | *A Tale of Two Cities*, “The Period”. |
| Emily Dickinson | “‘Hope’ is the thing with feathers”. “I dwell in Possibility”. “Tell all the truth but tell it slant”. |
| Frederick Douglass | “West India Emancipation”, speech delivered at Canandaigua in 1857. |
| Ralph Waldo Emerson | “Self-Reliance”, *Essays: First Series*. |
| Epictetus | *Enchiridion*, section 1, English translation attributed to Elizabeth Carter. |
| Benjamin Franklin | “The Way to Wealth”. |
| John Keats | *Endymion*, book I. |
| John Stuart Mill | *On Liberty*, chapter 1. |
| William Shakespeare | *Hamlet*, acts 2 and 5. *The Tempest*, act 4. *The Merchant of Venice*, act 5. |
| Percy Bysshe Shelley | “Ode to the West Wind”. |
| Jonathan Swift | “A Letter to a Young Gentleman, Lately Entered into Holy Orders”. |
| Alfred, Lord Tennyson | “Ulysses”. |
| Henry David Thoreau | *Walden*, “Where I Lived, and What I Lived For”. |
| Mark Twain | *Following the Equator*, epigraph to chapter 2. |
| Walt Whitman | “Song of Myself”, section 51. “Miracles”. |
| Oscar Wilde | *The Importance of Being Earnest*, act 1. |
