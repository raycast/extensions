# Bear Blog

Browse your own posts and media, write Markdown drafts, and publish to Bear Blog from Raycast for macOS and Windows.

## Connect your blog

1. Open an upgraded Bear Blog dashboard and go to **Settings → API**.
2. Generate an API key and copy the API URL shown alongside it.
3. Open a Bear Blog command in Raycast and enter the **API URL** and **API Key** when prompted. Use the Bear URL even if your blog uses a custom domain.

Each key connects one blog. See the [Bear Blog API guide](https://docs.bearblog.dev/api/) for details.

## Commands

- **Browse Posts** lists posts and standalone pages, newest first, with the total returned by Bear. Filter by type or publication status, then search titles, paths, and tags. Scroll to load older posts. While filtering, choose **Search All Titles** to search the remaining pages in the selected status. Open a post to read it and inspect its path, tags, and publication and modification dates. In Actions, choose **Edit Post** or open the post in your browser. A draft's **Copy Draft Preview Link** action copies a link anyone can open. If both you and someone in the dashboard edit the same field, review the two versions before saving. You can also permanently delete a post or page from Actions. To publish a draft immediately, open the post and choose **Publish Post…**.
- **Browse Images** shows your media library. Choose **Upload Image…** (`⌘U` on macOS, `Ctrl+U` on Windows) and select a local image up to 10 MB. Enable **Keep original size and format** to skip Bear’s image conversion. After upload, the gallery refreshes and shows the new file. Scroll to load older images or search by filename and tag. Choose **Search All Images** to include the remaining pages. Open an image to preview it and see its filename, upload date, type, tags, and source. Use Actions to copy its URL or Markdown, or permanently delete the image. The gallery lists files uploaded to Bear; images hosted elsewhere only appear inside the posts that embed them.
- **Create Post** starts in Draft. To resume an unfinished form, search for **Drafts** in Raycast and select the entry with your post title. Choose **Save Draft** to save it to Bear Blog. Set the type to Post or Page and choose Draft, Published, or Scheduled. Scheduled posts are readable by direct link immediately and appear in post lists and feeds at the selected local date and time. You can set the URL slug, tags, discovery feed visibility, meta description, social image, canonical URL, alias, language, and CSS class. The same fields are available when editing. Reopen **Edit Post** on the same article to resume unsaved edits on this device. **Discard Local Edits…** removes that local copy. Saving clears it automatically. **Insert Image…** (`⌘⇧I` on macOS, `Ctrl+Shift+I` on Windows) appends an image to the body. **Choose Social Image…** fills the social image URL from the library.

**Ask Bear Blog** is the native Raycast AI entry. Open it in Raycast or mention `@bear-blog` in AI Chat. Ask which posts are scheduled, request a summary of a specific post, or list recently uploaded images. These tools read from the connected blog when invoked. Article text, including drafts you ask about, can be returned to Raycast AI.

Raycast displays a Markdown reading view. Open the web preview to see Bear's rendering of your theme, HTML, and LaTeX.

## Preview

The [16-second recording](media/bear-blog-demo.mp4) shows a photo uploaded to Bear Blog, opened in Browse Images, and identified by filename in Ask Bear Blog. The screenshots feature Yosemite photography by the National Park Service, including Cindy Jacoby, Bob Roney, and Christine Fey. [Yosemite photographs](https://www.nps.gov/yose/index.htm)

## Development

Use Node.js 22.22.2 or later, npm, and Raycast for macOS or Windows.

```sh
npm ci
npm run dev
```

Run `npm run check` to run the regression tests, build the commands and AI tools in `dist/`, and validate the extension with Raycast's linter.
